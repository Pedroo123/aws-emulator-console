import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { request as httpRequest } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { Agent } from "node:https";
import { request as httpsRequest } from "node:https";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import {
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ListTablesCommand,
  ScanCommand,
} from "@aws-sdk/client-dynamodb";
import {
  CreateFunctionCommand,
  DeleteFunctionCommand,
  LambdaClient,
  ListFunctionsCommand,
  type Runtime,
} from "@aws-sdk/client-lambda";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  ListBucketsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import {
  CreateQueueCommand,
  DeleteQueueCommand,
  ListQueuesCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import {
  CreateEventBusCommand,
  DeleteEventBusCommand,
  DescribeEventBusCommand,
  EventBridgeClient,
  ListEventBusesCommand,
} from "@aws-sdk/client-eventbridge";
import {
  CreateLogGroupCommand,
  DeleteLogGroupCommand,
  DescribeLogGroupsCommand,
  CloudWatchLogsClient,
} from "@aws-sdk/client-cloudwatch-logs";
import {
  CreateSecretCommand,
  DeleteSecretCommand,
  ListSecretsCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import {
  CreateTopicCommand,
  DeleteTopicCommand,
  ListTopicsCommand,
  SNSClient,
} from "@aws-sdk/client-sns";
import {
  DescribeInstancesCommand,
  EC2Client,
  RunInstancesCommand,
  TerminateInstancesCommand,
  type _InstanceType,
} from "@aws-sdk/client-ec2";
import {
  APIGatewayClient,
  CreateRestApiCommand,
  DeleteRestApiCommand,
  GetRestApisCommand,
} from "@aws-sdk/client-api-gateway";
import {
  CloudFormationClient,
  CreateStackCommand,
  DeleteStackCommand,
  ListStacksCommand,
} from "@aws-sdk/client-cloudformation";
import {
  CreateRoleCommand,
  CreateUserCommand,
  DeleteRoleCommand,
  DeleteUserCommand,
  IAMClient,
  ListRolesCommand,
  ListUsersCommand,
} from "@aws-sdk/client-iam";
import {
  CreateKeyCommand,
  KMSClient,
  ListKeysCommand,
  ScheduleKeyDeletionCommand,
} from "@aws-sdk/client-kms";
import {
  CreateStreamCommand,
  DeleteStreamCommand,
  KinesisClient,
  ListStreamsCommand,
} from "@aws-sdk/client-kinesis";
import {
  CreateDeliveryStreamCommand,
  DeleteDeliveryStreamCommand,
  FirehoseClient,
  ListDeliveryStreamsCommand,
} from "@aws-sdk/client-firehose";
import {
  CreateRepositoryCommand,
  DeleteRepositoryCommand,
  DescribeRepositoriesCommand,
  ECRClient,
} from "@aws-sdk/client-ecr";
import {
  CreateClusterCommand,
  DeleteClusterCommand,
  ECSClient,
  ListClustersCommand,
} from "@aws-sdk/client-ecs";
import {
  CreateDBInstanceCommand,
  DeleteDBInstanceCommand,
  DescribeDBInstancesCommand,
  RDSClient,
} from "@aws-sdk/client-rds";
import {
  DeleteParameterCommand,
  DescribeParametersCommand,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm";
import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  ListStateMachinesCommand,
  SFNClient,
} from "@aws-sdk/client-sfn";
import {
  CreateHostedZoneCommand,
  DeleteHostedZoneCommand,
  ListHostedZonesCommand,
  Route53Client,
} from "@aws-sdk/client-route-53";
import {
  CloudWatchClient,
  DeleteAlarmsCommand,
  DescribeAlarmsCommand,
  PutMetricAlarmCommand,
} from "@aws-sdk/client-cloudwatch";
import {
  AthenaClient,
  CreateWorkGroupCommand,
  DeleteWorkGroupCommand,
  ListWorkGroupsCommand,
} from "@aws-sdk/client-athena";
import {
  CreateDatabaseCommand,
  DeleteDatabaseCommand,
  GetDatabasesCommand,
  GlueClient,
} from "@aws-sdk/client-glue";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.PORT || 3000);
const region = process.env.AWS_REGION || "us-west-2";
const fallbackCredentials = { accessKeyId: "local", secretAccessKey: "local" };
const emulatorRoot = join(homedir(), ".aws", "emulator");
const healthTimeoutMs = 1000;

type ResourceBody = {
  service?: string;
  name?: string;
  value?: string;
  url?: string;
  arn?: string;
  [key: string]: unknown;
};

type ResourceValue = {
  name?: string;
  created?: string;
  [key: string]: unknown;
};

type ServiceDefinition = {
  label: string;
  type: string;
  client: string;
  fields?: Array<{ id: string; label: string; type?: string; placeholder?: string; required?: boolean }>;
  create?: (client: any, body: ResourceBody) => Promise<unknown>;
  list?: (client: any) => Promise<ResourceValue[]>;
  remove?: (client: any, resource: ResourceBody) => Promise<unknown>;
};

function endpointFrom(requestUrl: URL): string {
  const endpoint = requestUrl.searchParams.get("endpoint");
  if (!endpoint) throw new Error("An emulator endpoint is required.");
  const parsed = new URL(endpoint);
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Endpoint must use HTTP or HTTPS.");
  return parsed.toString().replace(/\/$/, "");
}

async function emulatorOptions(endpoint: string): Promise<Record<string, unknown>> {
  const parsed = new URL(endpoint);
  const directory = join(homedir(), ".aws", "emulator", parsed.port || "9297");
  let credentials = fallbackCredentials;
  let ca;
  try {
    const credentialsFile = await readFile(join(directory, "emulator_credentials"), "utf8");
    const values = Object.fromEntries(credentialsFile.split("\n").filter((line) => line.includes("=")).map((line) => line.split("=", 2).map((value) => value.trim())));
    if (values.aws_access_key_id && values.aws_secret_access_key) {
      credentials = { accessKeyId: values.aws_access_key_id, secretAccessKey: values.aws_secret_access_key };
    }
  } catch {
    // The fallback credentials support an emulator started with --auth off.
  }
  if (parsed.protocol === "https:") {
    ca = await readFile(join(directory, "ca.pem"));
  }
  return {
    endpoint,
    region,
    credentials,
    disableHostPrefix: true,
    ...(ca ? { requestHandler: new NodeHttpHandler({ httpsAgent: new Agent({ ca }) }) } : {}),
  };
}

type EmulatorInstance = {
  endpoint: string;
  port: number;
};

function checkHealth(endpoint: string, ca?: Buffer): Promise<boolean> {
  const parsed = new URL(endpoint);
  const request = parsed.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve) => {
    const requestOptions = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: "/__admin/health",
      method: "GET",
      ...(ca ? { ca } : {}),
    };
    const healthRequest = request(requestOptions, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve(response.statusCode === 200 && body.trim() === "ok"));
    });
    healthRequest.setTimeout(healthTimeoutMs, () => {
      healthRequest.destroy();
      resolve(false);
    });
    healthRequest.on("error", () => resolve(false));
    healthRequest.end();
  });
}

async function discoverEmulators(): Promise<EmulatorInstance[]> {
  let entries;
  try {
    entries = await readdir(emulatorRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const candidates = entries
    .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
    .map((entry) => ({ port: Number(entry.name), directory: join(emulatorRoot, entry.name) }))
    .filter(({ port }) => port > 0 && port <= 65535);

  const discovered = await Promise.all(candidates.map(async ({ port, directory }) => {
    let ca: Buffer | undefined;
    try {
      ca = await readFile(join(directory, "ca.pem"));
    } catch {
      // An instance without a CA uses plain HTTP.
    }
    const endpoint = `${ca ? "https" : "http"}://127.0.0.1:${port}`;
    return await checkHealth(endpoint, ca) ? { endpoint, port } : null;
  }));

  return discovered.filter((instance): instance is EmulatorInstance => instance !== null)
    .sort((left, right) => left.port - right.port);
}

async function clients(endpoint: string): Promise<Record<string, any>> {
  const options = await emulatorOptions(endpoint);
  return {
    S3: new S3Client(options),
    DynamoDB: new DynamoDBClient(options),
    SQS: new SQSClient(options),
    Lambda: new LambdaClient(options),
    EventBridge: new EventBridgeClient(options),
    CloudWatchLogs: new CloudWatchLogsClient(options),
    SecretsManager: new SecretsManagerClient(options),
    SNS: new SNSClient(options),
    EC2: new EC2Client(options),
    APIGateway: new APIGatewayClient(options),
    CloudFormation: new CloudFormationClient(options),
    IAM: new IAMClient(options),
    IAMRole: new IAMClient(options),
    KMS: new KMSClient(options),
    Kinesis: new KinesisClient(options),
    Firehose: new FirehoseClient(options),
    ECR: new ECRClient(options),
    ECS: new ECSClient(options),
    RDS: new RDSClient(options),
    SSM: new SSMClient(options),
    StepFunctions: new SFNClient(options),
    Route53: new Route53Client(options),
    CloudWatch: new CloudWatchClient(options),
    Athena: new AthenaClient(options),
    Glue: new GlueClient(options),
  };
}

function crc32(data: Buffer): number {
  let checksum = 0xffffffff;
  for (const byte of data) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = (checksum >>> 1) ^ (checksum & 1 ? 0xedb88320 : 0);
    }
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

function lambdaZip(sourceCode: string): Buffer {
  const filename = Buffer.from("index.js");
  const source = Buffer.from(sourceCode || "exports.handler = async () => ({ statusCode: 200, body: \"ok\" });");
  const checksum = crc32(source);
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt32LE(checksum, 14);
  localHeader.writeUInt32LE(source.length, 18);
  localHeader.writeUInt32LE(source.length, 22);
  localHeader.writeUInt16LE(filename.length, 26);
  const localFile = Buffer.concat([localHeader, filename, source]);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt32LE(checksum, 16);
  centralHeader.writeUInt32LE(source.length, 20);
  centralHeader.writeUInt32LE(source.length, 24);
  centralHeader.writeUInt16LE(filename.length, 28);
  const centralDirectory = Buffer.concat([centralHeader, filename]);

  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(1, 8);
  endRecord.writeUInt16LE(1, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localFile.length, 16);
  return Buffer.concat([localFile, centralDirectory, endRecord]);
}

async function waitForDynamoTableActive(client: any, tableName: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const result = await client.send(new DescribeTableCommand({ TableName: tableName }));
      if (result.Table?.TableStatus === "ACTIVE") return;
    } catch (error) {
      const errorName = error && typeof error === "object" && "name" in error ? error.name : undefined;
      if (errorName !== "ResourceNotFoundException") throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`DynamoDB table ${tableName} did not become active in time.`);
}

const serviceCatalog: Record<string, ServiceDefinition> = {
  S3: {
    label: "Simple Storage", type: "Bucket", client: "S3",
    create: async (client, body) => {
      await client.send(new CreateBucketCommand({ Bucket: body.name }));
      return client.send(new PutObjectCommand({
        Bucket: body.name,
        Key: "placeholder.txt",
        Body: `Placeholder object for ${body.name}`,
        ContentType: "text/plain",
      }));
    },
    list: (client) => client.send(new ListBucketsCommand({})).then((result) => (result.Buckets || []).map((item) => ({ name: item.Name, created: item.CreationDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteBucketCommand({ Bucket: resource.name })),
  },
  DynamoDB: {
    label: "DynamoDB", type: "Table", client: "DynamoDB",
    create: async (client, body) => {
      if (!body.name) throw new Error("DynamoDB table name is required.");
      await client.send(new CreateTableCommand({
        TableName: body.name,
        AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
        KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
        BillingMode: "PAY_PER_REQUEST",
      }));
      await waitForDynamoTableActive(client, body.name);
    },
    list: (client) => client.send(new ListTablesCommand({})).then((result) => (result.TableNames || []).map((name) => ({ name }))),
    remove: (client, resource) => client.send(new DeleteTableCommand({ TableName: resource.name })),
  },
  SQS: {
    label: "Queue Service", type: "Queue", client: "SQS",
    create: (client, body) => client.send(new CreateQueueCommand({ QueueName: body.name })),
    list: (client) => client.send(new ListQueuesCommand({})).then((result) => (result.QueueUrls || []).map((url) => ({ name: url.split("/").pop(), url }))),
    remove: (client, resource) => client.send(new DeleteQueueCommand({ QueueUrl: resource.url })),
  },
  SNS: {
    label: "Simple Notification", type: "Topic", client: "SNS",
    create: (client, body) => client.send(new CreateTopicCommand({ Name: body.name })),
    list: (client) => client.send(new ListTopicsCommand({})).then((result) => (result.Topics || []).map((item) => ({ name: item.TopicArn.split(":").pop(), arn: item.TopicArn }))),
    remove: (client, resource) => client.send(new DeleteTopicCommand({ TopicArn: resource.arn })),
  },
  EventBridge: {
    label: "EventBridge", type: "Event bus", client: "EventBridge",
    create: (client, body) => client.send(new CreateEventBusCommand({ Name: body.name })),
    list: (client) => client.send(new ListEventBusesCommand({})).then((result) => (result.EventBuses || []).map((item) => ({ name: item.Name, created: item.CreationTime?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteEventBusCommand({ Name: resource.name })),
  },
  CloudWatchLogs: {
    label: "CloudWatch Logs", type: "Log group", client: "CloudWatchLogs",
    create: (client, body) => client.send(new CreateLogGroupCommand({ logGroupName: body.name })),
    list: (client) => client.send(new DescribeLogGroupsCommand({})).then((result) => (result.logGroups || []).map((item) => ({ name: item.logGroupName, created: item.creationTime ? new Date(item.creationTime).toISOString() : "" }))),
    remove: (client, resource) => client.send(new DeleteLogGroupCommand({ logGroupName: resource.name })),
  },
  SecretsManager: {
    label: "Secrets Manager", type: "Secret", client: "SecretsManager",
    create: (client, body) => client.send(new CreateSecretCommand({ Name: body.name, SecretString: body.value || "" })),
    list: (client) => client.send(new ListSecretsCommand({})).then((result) => (result.SecretList || []).map((item) => ({ name: item.Name, created: item.CreatedDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteSecretCommand({ SecretId: resource.name, ForceDeleteWithoutRecovery: true })),
  },
  Lambda: {
    label: "Lambda", type: "Function", client: "Lambda",
    fields: [
      { id: "runtime", label: "Runtime", placeholder: "nodejs22.x", required: true },
      { id: "handler", label: "Handler", placeholder: "index.handler", required: true },
      { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role", required: true },
      { id: "sourceCode", label: "Source code", type: "textarea", placeholder: "exports.handler = async () => ({ statusCode: 200, body: \"ok\" });" },
    ],
    create: (client, body) => client.send(new CreateFunctionCommand({
      FunctionName: body.name,
      Runtime: (typeof body.runtime === "string" && body.runtime ? body.runtime : "nodejs22.x") as Runtime,
      Handler: typeof body.handler === "string" && body.handler ? body.handler : "index.handler",
      Role: typeof body.roleArn === "string" && body.roleArn ? body.roleArn : "arn:aws:iam::000000000000:role/local-role",
      Code: { ZipFile: lambdaZip(typeof body.sourceCode === "string" ? body.sourceCode : "") },
      Publish: true,
    })),
    list: (client) => client.send(new ListFunctionsCommand({})).then((result) => (result.Functions || []).map((item) => ({ name: item.FunctionName, created: item.LastModified || "" }))),
    remove: (client, resource) => client.send(new DeleteFunctionCommand({ FunctionName: resource.name })),
  },
  EC2: {
    label: "Elastic Compute Cloud", type: "Instance", client: "EC2",
    create: (client, body) => client.send(new RunInstancesCommand({
      ImageId: body.imageId as string,
      InstanceType: (typeof body.instanceType === "string" && body.instanceType ? body.instanceType : "t3.micro") as _InstanceType,
      MinCount: 1,
      MaxCount: 1,
      TagSpecifications: [{ ResourceType: "instance", Tags: [{ Key: "Name", Value: typeof body.name === "string" ? body.name : "" }] }],
    })),
    list: async (client) => {
      const result = await client.send(new DescribeInstancesCommand({}));
      return (result.Reservations || []).flatMap((reservation: any) => (reservation.Instances || []).map((instance: any) => ({
        name: instance.Tags?.find((tag: any) => tag.Key === "Name")?.Value || instance.InstanceId,
        instanceId: instance.InstanceId,
        state: instance.State?.Name || "unknown",
        instanceType: instance.InstanceType,
        imageId: instance.ImageId,
      })));
    },
    remove: (client, resource) => client.send(new TerminateInstancesCommand({
      InstanceIds: [typeof resource.instanceId === "string" ? resource.instanceId : resource.name as string],
    })),
  },
  APIGateway: {
    label: "API Gateway", type: "REST API", client: "APIGateway",
    create: (client, body) => client.send(new CreateRestApiCommand({ name: body.name })),
    list: (client) => client.send(new GetRestApisCommand({})).then((result) => (result.items || []).map((item) => ({ name: item.name, apiId: item.id, created: item.createdDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteRestApiCommand({ restApiId: typeof resource.apiId === "string" ? resource.apiId : resource.name })),
  },
  CloudFormation: {
    label: "CloudFormation", type: "Stack", client: "CloudFormation",
    fields: [{ id: "templateBody", label: "Template body", type: "textarea", placeholder: '{"Resources":{}}', required: true }],
    create: (client, body) => client.send(new CreateStackCommand({ StackName: body.name, TemplateBody: body.templateBody as string })),
    list: (client) => client.send(new ListStacksCommand({})).then((result) => (result.StackSummaries || []).map((item) => ({ name: item.StackName, stackId: item.StackId, state: item.StackStatus, created: item.CreationTime?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteStackCommand({ StackName: typeof resource.stackId === "string" ? resource.stackId : resource.name })),
  },
  IAM: {
    label: "IAM", type: "User", client: "IAM",
    create: (client, body) => client.send(new CreateUserCommand({ UserName: body.name })),
    list: (client) => client.send(new ListUsersCommand({})).then((result) => (result.Users || []).map((item) => ({ name: item.UserName, userId: item.UserId, created: item.CreateDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteUserCommand({ UserName: resource.name })),
  },
  IAMRole: {
    label: "IAM Roles", type: "Role", client: "IAMRole",
    create: (client, body) => client.send(new CreateRoleCommand({
      RoleName: body.name,
      AssumeRolePolicyDocument: JSON.stringify({
        Version: "2012-10-17",
        Statement: [{ Effect: "Allow", Principal: { Service: "firehose.amazonaws.com" }, Action: "sts:AssumeRole" }],
      }),
    })),
    list: (client) => client.send(new ListRolesCommand({})).then((result) => (result.Roles || []).map((item) => ({ name: item.RoleName, roleArn: item.Arn, created: item.CreateDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteRoleCommand({ RoleName: resource.name })),
  },
  KMS: {
    label: "Key Management", type: "Key", client: "KMS",
    create: (client, body) => client.send(new CreateKeyCommand({ Description: body.name })),
    list: (client) => client.send(new ListKeysCommand({})).then((result) => (result.Keys || []).map((item) => ({ name: item.KeyId, keyId: item.KeyId }))),
    remove: (client, resource) => client.send(new ScheduleKeyDeletionCommand({ KeyId: typeof resource.keyId === "string" ? resource.keyId : resource.name, PendingWindowInDays: 7 })),
  },
  Kinesis: {
    label: "Kinesis", type: "Stream", client: "Kinesis",
    fields: [{ id: "shardCount", label: "Shard count", type: "number", placeholder: "1" }],
    create: (client, body) => client.send(new CreateStreamCommand({ StreamName: body.name, ShardCount: Number(body.shardCount) || 1 })),
    list: (client) => client.send(new ListStreamsCommand({})).then((result) => (result.StreamNames || []).map((name) => ({ name }))),
    remove: (client, resource) => client.send(new DeleteStreamCommand({ StreamName: resource.name })),
  },
  Firehose: {
    label: "Kinesis Firehose", type: "Delivery stream", client: "Firehose",
    fields: [
      { id: "bucketArn", label: "S3 bucket ARN", placeholder: "arn:aws:s3:::local-bucket" },
      { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role" },
      { id: "prefix", label: "Object prefix", placeholder: "events/" },
    ],
    create: (client, body) => client.send(new CreateDeliveryStreamCommand({
      DeliveryStreamName: body.name,
      DeliveryStreamType: "DirectPut",
      ExtendedS3DestinationConfiguration: {
        BucketARN: typeof body.bucketArn === "string" && body.bucketArn ? body.bucketArn : "arn:aws:s3:::local-bucket",
        RoleARN: typeof body.roleArn === "string" && body.roleArn ? body.roleArn : "arn:aws:iam::000000000000:role/local-role",
        Prefix: typeof body.prefix === "string" ? body.prefix : "",
      },
    })),
    list: (client) => client.send(new ListDeliveryStreamsCommand({})).then((result) => (result.DeliveryStreamNames || []).map((name) => ({ name }))),
    remove: (client, resource) => client.send(new DeleteDeliveryStreamCommand({ DeliveryStreamName: resource.name })),
  },
  ECR: {
    label: "Elastic Container Registry", type: "Repository", client: "ECR",
    create: (client, body) => client.send(new CreateRepositoryCommand({ repositoryName: body.name })),
    list: (client) => client.send(new DescribeRepositoriesCommand({})).then((result) => (result.repositories || []).map((item) => ({ name: item.repositoryName, uri: item.repositoryUri, created: item.createdAt?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteRepositoryCommand({ repositoryName: resource.name, force: true })),
  },
  ECS: {
    label: "Elastic Container Service", type: "Cluster", client: "ECS",
    create: (client, body) => client.send(new CreateClusterCommand({ clusterName: body.name })),
    list: (client) => client.send(new ListClustersCommand({})).then((result) => (result.clusterArns || []).map((arn) => ({ name: arn.split("/").pop(), arn }))),
    remove: (client, resource) => client.send(new DeleteClusterCommand({ cluster: typeof resource.arn === "string" ? resource.arn : resource.name })),
  },
  RDS: {
    label: "Relational Database", type: "DB instance", client: "RDS",
    fields: [
      { id: "engine", label: "Engine", placeholder: "postgres", required: true },
      { id: "dbInstanceClass", label: "Instance class", placeholder: "db.t3.micro", required: true },
      { id: "allocatedStorage", label: "Storage (GB)", type: "number", placeholder: "20", required: true },
      { id: "masterUsername", label: "Master username", placeholder: "admin", required: true },
      { id: "masterUserPassword", label: "Master password", type: "password", required: true },
    ],
    create: (client, body) => client.send(new CreateDBInstanceCommand({
      DBInstanceIdentifier: body.name,
      Engine: body.engine as string,
      DBInstanceClass: body.dbInstanceClass as string,
      AllocatedStorage: Number(body.allocatedStorage) || 20,
      MasterUsername: body.masterUsername as string,
      MasterUserPassword: body.masterUserPassword as string,
    })),
    list: (client) => client.send(new DescribeDBInstancesCommand({})).then((result) => (result.DBInstances || []).map((item) => ({ name: item.DBInstanceIdentifier, state: item.DBInstanceStatus, engine: item.Engine, created: item.InstanceCreateTime?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteDBInstanceCommand({ DBInstanceIdentifier: resource.name, SkipFinalSnapshot: true, DeleteAutomatedBackups: true })),
  },
  SSM: {
    label: "Systems Manager", type: "Parameter", client: "SSM",
    fields: [{ id: "value", label: "Value", type: "textarea", required: true }],
    create: (client, body) => client.send(new PutParameterCommand({ Name: body.name, Value: body.value as string, Type: "String" })),
    list: (client) => client.send(new DescribeParametersCommand({})).then((result) => (result.Parameters || []).map((item) => ({ name: item.Name, parameterType: item.Type, created: item.LastModifiedDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteParameterCommand({ Name: resource.name })),
  },
  StepFunctions: {
    label: "Step Functions", type: "State machine", client: "StepFunctions",
    fields: [
      { id: "definition", label: "Definition", type: "textarea", placeholder: '{"StartAt":"Pass","States":{"Pass":{"Type":"Pass","End":true}}}', required: true },
      { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role", required: true },
    ],
    create: (client, body) => client.send(new CreateStateMachineCommand({ name: body.name, definition: body.definition as string, roleArn: body.roleArn as string })),
    list: (client) => client.send(new ListStateMachinesCommand({})).then((result) => (result.stateMachines || []).map((item) => ({ name: item.name, stateMachineArn: item.stateMachineArn, type: item.type, created: item.creationDate?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteStateMachineCommand({ stateMachineArn: typeof resource.stateMachineArn === "string" ? resource.stateMachineArn : resource.name })),
  },
  Route53: {
    label: "Route 53", type: "Hosted zone", client: "Route53",
    create: (client, body) => client.send(new CreateHostedZoneCommand({ Name: body.name, CallerReference: `${Date.now()}-${body.name}` })),
    list: (client) => client.send(new ListHostedZonesCommand({})).then((result) => (result.HostedZones || []).map((item) => ({ name: item.Name?.replace(/\.$/, ""), hostedZoneId: item.Id, privateZone: item.Config?.PrivateZone ? "private" : "public" }))),
    remove: (client, resource) => client.send(new DeleteHostedZoneCommand({ Id: typeof resource.hostedZoneId === "string" ? resource.hostedZoneId : resource.name })),
  },
  CloudWatch: {
    label: "CloudWatch", type: "Alarm", client: "CloudWatch",
    fields: [
      { id: "metricName", label: "Metric name", placeholder: "LocalMetric", required: true },
      { id: "namespace", label: "Namespace", placeholder: "AWS/Local", required: true },
    ],
    create: (client, body) => client.send(new PutMetricAlarmCommand({
      AlarmName: body.name,
      MetricName: body.metricName as string,
      Namespace: body.namespace as string,
      ComparisonOperator: "GreaterThanThreshold",
      EvaluationPeriods: 1,
      Period: 60,
      Statistic: "Average",
      Threshold: 1,
    })),
    list: (client) => client.send(new DescribeAlarmsCommand({})).then((result) => (result.MetricAlarms || []).map((item) => ({ name: item.AlarmName, state: item.StateValue, metricName: item.MetricName, created: item.AlarmConfigurationUpdatedTimestamp?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteAlarmsCommand({ AlarmNames: [resource.name as string] })),
  },
  Athena: {
    label: "Athena", type: "Workgroup", client: "Athena",
    create: (client, body) => client.send(new CreateWorkGroupCommand({ Name: body.name })),
    list: (client) => client.send(new ListWorkGroupsCommand({})).then((result) => (result.WorkGroups || []).map((item) => ({ name: item.Name, state: item.State, created: item.CreationTime?.toISOString() || "" }))),
    remove: (client, resource) => client.send(new DeleteWorkGroupCommand({ WorkGroup: resource.name })),
  },
  Glue: {
    label: "Glue", type: "Database", client: "Glue",
    create: (client, body) => client.send(new CreateDatabaseCommand({ DatabaseInput: { Name: body.name } })),
    list: (client) => client.send(new GetDatabasesCommand({})).then((result) => (result.DatabaseList || []).map((item) => ({ name: item.Name, description: item.Description || "" }))),
    remove: (client, resource) => client.send(new DeleteDatabaseCommand({ Name: resource.name })),
  },
};

function normalizedResources(service: string, values: ResourceValue[]) {
  const definition = serviceCatalog[service];
  return values.map((item) => ({ id: `${service}-${item.name}`, service, name: item.name, type: definition.type, created: item.created || "", status: "Active", ...item }));
}

type ResourceListResult = {
  resources: ResourceValue[];
  errors: Array<{ service: string; message: string }>;
};

async function listResources(endpoint: string): Promise<ResourceListResult> {
  const serviceClients = await clients(endpoint);
  const entries = await Promise.all(Object.entries(serviceCatalog).map(async ([service, definition]) => {
    if (!definition.list) return { service, values: [], error: null };
    try {
      return { service, values: normalizedResources(service, await definition.list(serviceClients[definition.client])), error: null };
    } catch (error) {
      return {
        service,
        values: [],
        error: error instanceof Error ? error.message : "The service could not be listed.",
      };
    }
  }));
  return {
    resources: entries.flatMap((entry) => entry.values),
    errors: entries.filter((entry): entry is typeof entry & { error: string } => Boolean(entry.error))
      .map(({ service, error }) => ({ service, message: error })),
  };
}

async function createResource(endpoint: string, body: ResourceBody) {
  const serviceClients = await clients(endpoint);
  if (!body.name || !body.service) throw new Error("Service and resource name are required.");
  if (body.service === "EC2" && (typeof body.imageId !== "string" || !/^ami-[0-9a-f]+$/i.test(body.imageId))) {
    throw new Error("EC2 requires a valid AMI ID such as ami-12345678.");
  }
  if (body.service === "Lambda" && typeof body.runtime === "string" && !body.runtime.trim()) {
    throw new Error("Lambda requires a runtime such as nodejs22.x.");
  }
  const definition = serviceCatalog[body.service];
  if (!definition?.create) throw new Error(`${body.service} creation is not available in the console form yet.`);
  console.info(JSON.stringify({ event: "resource.create.started", endpoint, service: body.service, name: body.name }));
  try {
    await definition.create(serviceClients[definition.client], body);
    console.info(JSON.stringify({ event: "resource.create.completed", endpoint, service: body.service, name: body.name }));
  } catch (error) {
    console.error(JSON.stringify({
      event: "resource.create.failed",
      endpoint,
      service: body.service,
      name: body.name,
      error: error instanceof Error ? error.message : "The resource could not be created.",
    }));
    throw error;
  }
  return (await listResources(endpoint)).resources.find((resource) => resource.service === body.service && resource.name === body.name);
}

async function deleteResource(endpoint: string, body: ResourceBody) {
  const serviceClients = await clients(endpoint);
  if (!body.service || !body.name) throw new Error("Service and resource name are required.");
  const definition = serviceCatalog[body.service];
  if (!definition?.remove) throw new Error(`Unsupported service: ${body.service}`);
  await definition.remove(serviceClients[definition.client], body);
}

function dynamoValue(value: any): unknown {
  if (!value || typeof value !== "object") return value;
  if ("S" in value) return value.S;
  if ("N" in value) return Number(value.N);
  if ("B" in value) return "[Binary]";
  if ("BOOL" in value) return value.BOOL;
  if ("NULL" in value) return null;
  if ("L" in value) return value.L.map(dynamoValue);
  if ("M" in value) return Object.fromEntries(Object.entries(value.M).map(([key, item]) => [key, dynamoValue(item)]));
  if ("SS" in value) return value.SS;
  if ("NS" in value) return value.NS.map(Number);
  if ("BS" in value) return value.BS.map(() => "[Binary]");
  return value;
}

async function resourceDetail(endpoint: string, service: string, name: string) {
  const serviceClients = await clients(endpoint);
  if (service === "S3") {
    const result = await serviceClients.S3.send(new ListObjectsV2Command({ Bucket: name, MaxKeys: 100 }));
    const objects = await Promise.all((result.Contents || []).map(async (item) => {
      const object: Record<string, unknown> = {
        key: item.Key,
        size: item.Size,
        lastModified: item.LastModified?.toISOString() || "",
        eTag: item.ETag,
        storageClass: item.StorageClass,
      };
      if (typeof item.Key === "string" && typeof item.Size === "number" && item.Size <= 262144) {
        try {
          const data = await serviceClients.S3.send(new GetObjectCommand({ Bucket: name, Key: item.Key }));
          const contentType = data.ContentType || "";
          if (!contentType || /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded))/i.test(contentType) ||
              /\.(txt|json|xml|csv|log|js|ts|html|css|ya?ml|md)$/i.test(item.Key)) {
            object.preview = await data.Body?.transformToString();
          }
        } catch {
          // Object metadata is still useful if emulator credentials cannot read the body.
        }
      }
      return object;
    }));
    return { kind: "objects", count: objects.length, isTruncated: Boolean(result.IsTruncated), objects };
  }
  if (service === "DynamoDB") {
    const items: unknown[] = [];
    let exclusiveStartKey: Record<string, any> | undefined;
    do {
      const result = await serviceClients.DynamoDB.send(new ScanCommand({
        TableName: name,
        Limit: 100,
        ExclusiveStartKey: exclusiveStartKey,
      }));
      for (const item of result.Items || []) {
        items.push(Object.fromEntries(Object.entries(item).map(([key, value]) => [key, dynamoValue(value)])));
      }
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey && Object.keys(exclusiveStartKey).length && items.length < 1000);
    return { kind: "table", count: items.length, items };
  }
  throw new Error(`${service} resource data is not available yet.`);
}

async function jsonBody(request: IncomingMessage): Promise<ResourceBody> {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

async function handleApi(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  try {
    if (request.method === "GET" && url.pathname === "/api/services") {
      return sendJson(response, 200, {
        services: Object.entries(serviceCatalog).map(([id, definition]) => ({
          id,
          label: definition.label,
          type: definition.type,
          canCreate: Boolean(definition.create),
          fields: definition.fields || [],
        })),
      });
    }
    if (request.method === "GET" && url.pathname === "/api/emulators") {
      return sendJson(response, 200, { emulators: await discoverEmulators() });
    }
    const endpoint = endpointFrom(url);
    if (request.method === "GET" && url.pathname === "/api/resources") {
      return sendJson(response, 200, await listResources(endpoint));
    }
    if (request.method === "GET" && url.pathname === "/api/resource-detail") {
      const service = url.searchParams.get("service");
      const name = url.searchParams.get("name");
      if (!service || !name) throw new Error("Service and resource name are required.");
      return sendJson(response, 200, await resourceDetail(endpoint, service, name));
    }
    if (request.method === "POST" && url.pathname === "/api/resources") {
      return sendJson(response, 201, { resource: await createResource(endpoint, await jsonBody(request)) });
    }
    if (request.method === "DELETE" && url.pathname === "/api/resources") {
      await deleteResource(endpoint, await jsonBody(request));
      return sendJson(response, 200, { ok: true });
    }
    return sendJson(response, 404, { error: "API route not found." });
  } catch (error) {
    return sendJson(response, 502, { error: error instanceof Error ? error.message : "The emulator request failed." });
  }
}

async function serveStatic(response: ServerResponse, pathname: string): Promise<void> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = normalize(join(root, requested));
  if (!filePath.startsWith(root)) return sendJson(response, 403, { error: "Forbidden." });
  try {
    const content = await readFile(filePath);
    const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
    response.writeHead(200, { "content-type": `${types[extname(filePath)] || "application/octet-stream"}; charset=utf-8` });
    response.end(content);
  } catch {
    sendJson(response, 404, { error: "File not found." });
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${request.headers.host || "127.0.0.1"}`);
  if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
  else await serveStatic(response, url.pathname);
}).listen(port, () => console.log(`AWS Emulator Console running at http://127.0.0.1:${port}`));
