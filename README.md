# AWS Emulator Console

**A local web UI for AWS Emulator: create, browse and delete AWS resources on
your machine, without writing AWS CLI commands.**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![AWS SDK for JavaScript v3](https://img.shields.io/badge/AWS_SDK_for_JavaScript-v3-FF9900)

![AWS Emulator Console overview showing resource counts per AWS service](docs/screenshot.png)

- 🧰 **One console, many services:** S3, DynamoDB, Lambda, SQS, SNS, EC2, IAM,
  CloudFormation and [more](#what-this-console-can-create)
- 🔎 **Look inside your data:** browse S3 objects and DynamoDB table items
- ⚡ **Quick start:** `npm install && npm start`, with automatic discovery of
  running emulator instances
- 🔁 **Works with your code:** resources are shared with the AWS CLI and SDKs
  pointed at the same [AWS Emulator](https://github.com/aws/aws-emulator)
  endpoint

The console sends requests through AWS SDK for JavaScript clients to the
emulator's normal AWS-compatible endpoint. This is an independent project, not
an official AWS product.

⭐ **If this saves you some CLI typing, a star helps other developers find it.**

> **Important:** AWS Emulator and this console are for local development and
> testing. Do not use them for production workloads or security testing.

## Release notes

### Unreleased — Expanded AWS resource management

- Added automatic discovery of running AWS Emulator instances from
  `~/.aws/emulator/<port>/` using the local health endpoint.
- Expanded the console catalog from the original services to a broader set of
  AWS resources: API Gateway, CloudFormation, IAM users and roles, KMS,
  Kinesis, Firehose, ECR, ECS, RDS, Systems Manager, Step Functions, Route 53,
  CloudWatch, Athena and Glue.
- Added create, list and delete forms for the supported resource types, with
  service-specific fields.
- Added Lambda creation with runtime, handler, role ARN and inline source code.
  The console packages the source into a ZIP deployment automatically.
- Added Firehose creation for `DirectPut` streams backed by an S3 destination.
  The destination bucket and IAM role must exist in the emulator first.
- Added structured backend logs for resource creation. Logs include the
  emulator endpoint, service, resource name and result without logging secret
  values.
- Resource inventory now tolerates unsupported operations from an emulator
  build and keeps displaying resources from the services that respond.

## How it works

AWS Emulator does not expose a separate console API. It exposes the AWS APIs
over one local HTTPS endpoint. This project has two parts:

1. The browser provides the resource-management UI.
2. `backend/server.ts` is a same-origin adapter that creates AWS SDK clients and points
   them at the configured emulator endpoint.

The adapter reads the emulator-generated certificate and credentials from
`~/.aws/emulator/<port>/` so requests are signed and HTTPS is trusted in the
same way as an SDK configured according to the official documentation.

## Prerequisites

- Node.js 20 or newer
- npm
- AWS Emulator installed and running

Follow the official setup path for your operating system:

- [AWS Emulator getting started](https://docs.aws.amazon.com/emulator/latest/userguide/getting-started.html)
- [Linux installation](https://docs.aws.amazon.com/emulator/latest/userguide/getting-started-linux.html)
- [Docker installation](https://docs.aws.amazon.com/emulator/latest/userguide/getting-started-docker.html)

The default server-mode endpoint is:

```text
https://127.0.0.1:9297
```

AWS Emulator writes its runtime files here by default:

```text
~/.aws/emulator/9297/
├── ca.pem
├── config
└── emulator_credentials
```

Check that the emulator is ready:

```bash
curl --cacert ~/.aws/emulator/9297/ca.pem \
  https://127.0.0.1:9297/__admin/health
```

The expected response is `ok`.

## Start the console

From this repository:

```bash
npm install
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

On startup, the console scans `~/.aws/emulator/<port>/` and checks each
instance's `__admin/health` endpoint. If the endpoint is still the default,
the first running emulator found is selected automatically. A manually
configured endpoint is preserved.

If the emulator uses another port, select **Configure endpoint** in the
console and enter its complete HTTPS URL, for example:

```text
https://127.0.0.1:9300
```

The adapter uses the port in that URL to find the matching emulator files
under `~/.aws/emulator/<port>/`.

## What this console can create

The current UI supports real create, list, and delete calls for:

| Service | Resource | Create behavior |
| --- | --- | --- |
| Amazon S3 | Bucket | Creates a bucket with the entered name |
| Amazon DynamoDB | Table | Creates an on-demand table with a string `id` partition key |
| Amazon SQS | Queue | Creates a queue with the entered name |
| Amazon SNS | Topic | Creates a topic with the entered name |
| Amazon EventBridge | Event bus | Creates an event bus with the entered name |
| Amazon CloudWatch Logs | Log group | Creates a log group with the entered name |
| AWS Secrets Manager | Secret | Creates a secret with an optional value |
| Amazon EC2 | Instance | Runs one instance with the entered AMI ID and instance type; the AMI must be a valid `ami-...` identifier |
| API Gateway | REST API | Creates and manages REST APIs |
| CloudFormation | Stack | Creates stacks from a template body |
| IAM | User | Creates and manages local IAM users |
| IAM Roles | Role | Creates and manages roles usable by local services |
| KMS | Key | Creates keys and schedules local deletion |
| Kinesis | Stream | Creates and manages data streams |
| Kinesis Firehose | Delivery stream | Creates, lists and deletes DirectPut streams with an S3 destination |
| ECR | Repository | Creates and manages repositories |
| ECS | Cluster | Creates and manages clusters |
| RDS | DB instance | Creates and manages database instances |
| Systems Manager | Parameter | Creates and manages string parameters |
| Step Functions | State machine | Creates and manages state machines |
| Route 53 | Hosted zone | Creates and manages hosted zones |
| CloudWatch | Alarm | Creates and manages metric alarms |
| Athena | Workgroup | Creates and manages workgroups |
| Glue | Database | Creates and manages Glue databases |

Lambda functions can be created with runtime, handler, role ARN and source
code. The console packages the source as a small ZIP deployment automatically.
If source code is omitted, it creates a minimal handler that returns `ok`.

### EC2 AMI requirement

EC2 creation requires an **actual AMI available to the local AWS Emulator**.
The console does not create or emulate an AMI automatically. Enter the AMI ID
in the form, for example:

```text
ami-12345678
```

The ID must be accepted by the emulator for the configured region. A
placeholder such as `ami-local` is invalid and will be rejected by the EC2
API.

All create actions are sent to the emulator. The browser does not treat
localStorage as the resource database. Refreshing the page lists the resources
that actually exist in the emulator. If a service operation is unavailable in
the emulator build, the console keeps the other services visible and reports
the affected service in the page.

## AWS SDK compatibility

AWS Emulator is designed to work with AWS CLI and AWS SDKs by changing the
endpoint and local trust/credential settings, not by changing application
logic. The official SDK setup is documented in
[Pointing your AWS SDK at AWS Emulator](https://docs.aws.amazon.com/emulator/latest/userguide/point-sdk-to-emulator.html).

For macOS/Linux SDK processes, the documented environment is:

```bash
export AWS_ENDPOINT_URL=https://127.0.0.1:9297
export AWS_SHARED_CREDENTIALS_FILE="$HOME/.aws/emulator/9297/emulator_credentials"
export AWS_CONFIG_FILE="$HOME/.aws/emulator/9297/config"
export AWS_CA_BUNDLE="$HOME/.aws/emulator/9297/ca.pem"
export AWS_EC2_METADATA_DISABLED=true
export AWS_DISABLE_HOST_PREFIX_INJECTION=true
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1
```

The console follows the same model internally:

- AWS SDK for JavaScript v3 clients
- SigV4 requests using the current emulator credentials
- the emulator CA certificate for HTTPS
- host-prefix injection disabled
- one configured region and one emulator endpoint

This means resources created by an SDK or the AWS CLI can be discovered by the
console, and resources created by the console can be used by SDK code.

For example, after configuring the environment above, an SDK call such as
`s3.createBucket(...)` and the console's **Create resource** action operate on
the same emulator state.

## Verify resources from your own solution

The console does not keep a separate resource database. Every create action is
sent to the configured AWS Emulator endpoint, so your application can verify
the resource through the normal AWS API using the same endpoint and local
credentials.

Configure the environment once in the shell where your application or AWS CLI
will run:

```bash
export AWS_ENDPOINT_URL=https://127.0.0.1:9297
export AWS_SHARED_CREDENTIALS_FILE="$HOME/.aws/emulator/9297/emulator_credentials"
export AWS_CONFIG_FILE="$HOME/.aws/emulator/9297/config"
export AWS_CA_BUNDLE="$HOME/.aws/emulator/9297/ca.pem"
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1
```

Then use each service's native read operation. For example:

```bash
# Storage and databases
aws s3api list-buckets --endpoint-url "$AWS_ENDPOINT_URL"
aws dynamodb list-tables --endpoint-url "$AWS_ENDPOINT_URL"

# Compute and functions
aws ec2 describe-instances --endpoint-url "$AWS_ENDPOINT_URL"
aws lambda list-functions --endpoint-url "$AWS_ENDPOINT_URL"

# Messaging and streaming
aws sqs list-queues --endpoint-url "$AWS_ENDPOINT_URL"
aws sns list-topics --endpoint-url "$AWS_ENDPOINT_URL"
aws kinesis list-streams --endpoint-url "$AWS_ENDPOINT_URL"
aws firehose list-delivery-streams --endpoint-url "$AWS_ENDPOINT_URL"

# Containers and orchestration
aws ecr describe-repositories --endpoint-url "$AWS_ENDPOINT_URL"
aws ecs list-clusters --endpoint-url "$AWS_ENDPOINT_URL"
aws stepfunctions list-state-machines --endpoint-url "$AWS_ENDPOINT_URL"

# Configuration and identity
aws iam list-users --endpoint-url "$AWS_ENDPOINT_URL"
aws iam list-roles --endpoint-url "$AWS_ENDPOINT_URL"
aws ssm describe-parameters --endpoint-url "$AWS_ENDPOINT_URL"
aws cloudformation list-stacks --endpoint-url "$AWS_ENDPOINT_URL"
```

For a specific resource, prefer its service-specific describe operation. For
example, use `aws lambda get-function --function-name my-function`, `aws
ecr describe-repositories --repository-names my-repository`, or `aws
cloudformation describe-stacks --stack-name my-stack`, always keeping the
same `--endpoint-url` and region.

The same rule applies to SDK code: configure the client with the emulator
endpoint, the emulator credentials, the emulator CA certificate and the same
region used by the console. A successful response from the SDK is the source
of truth that the resource exists in the emulated environment.

## Emulator scope versus console scope

AWS Emulator covers a much broader AWS API surface than the console currently
exposes. Its official repository organizes implementations by AWS service and
tracks known gaps and fidelity in the
[repository issues](https://github.com/aws/aws-emulator/tree/main/issues) and
[release information](https://github.com/aws/aws-emulator/releases).

The long-term goal of this project is to expose more of those SDK operations
through a generic service/operation interface, while keeping the emulator
itself as the source of truth. Adding a service to the emulator does not
automatically add a form to this console; the corresponding SDK client,
operation inputs, output display, and safe delete behavior must be added to
the console adapter.

## Contributing

Contributions are welcome. Before changing the project:

1. Start AWS Emulator and confirm its health endpoint responds with `ok`.
2. Install dependencies with `npm install`.
3. Run the console with `npm start`.
4. Make the smallest change that fully addresses the issue.
5. Run the checks below before opening a pull request.

```bash
npm install
node --check backend/app.js
npm run typecheck
git diff --check
```

When adding a service, update all of the related layers:

- Add the AWS SDK client package to `package.json`.
- Add the client and commands to the service catalog in `backend/server.ts`.
- Add the service navigation item and creation form behavior in `index.html`
  and `backend/app.js`.
- Add resource-specific presentation and styling when needed.
- Document the new resource and any emulator fidelity limitations in this
  README.
- Verify create, list, and delete behavior against a running local emulator.

Keep credentials, generated emulator certificates, `node_modules/`, and local
resource data out of commits. Use the emulator's generated credentials only
for local development, and never point validation commands at a production
AWS account.

Open pull requests with a clear description of the behavior changed, the
commands used for validation, and any emulator operations that could not be
verified locally.

## AWS Emulator limitations

According to the official documentation:

- Resource state is held in memory and is lost when the emulator stops.
- Use one region and one account per emulator instance.
- Emulator behavior differs by service and feature; check published fidelity
  information and known issues.
- IAM policy behavior is not equivalent to AWS and must not be used for
  security testing.
- The default local process uses HTTPS and generated credentials.

See the official
[AWS Emulator user guide](https://docs.aws.amazon.com/emulator/latest/userguide/what-is-service.html)
and [official repository](https://github.com/aws/aws-emulator) for the
current service coverage and release-specific behavior.

## Project files

| File | Purpose |
| --- | --- |
| `index.html` | Console layout |
| `styles.css` | Console styling |
| `backend/app.js` | Browser state, views, and API calls |
| `backend/server.ts` | AWS SDK adapter and static file server |

## Keywords

AWS Emulator web console · AWS Emulator GUI · local AWS dashboard · local
cloud development · offline AWS testing · S3 browser · DynamoDB viewer · SQS ·
SNS · Lambda · AWS SDK for JavaScript v3 · TypeScript · developer tools
