const state = {
  view: "overview",
  service: null,
  resources: [],
  selectedResourceId: null,
  endpoint: (() => {
    const stored = localStorage.getItem("emulator-endpoint");
    return !stored || stored === "http://127.0.0.1:4566" ? "https://127.0.0.1:9297" : stored;
  })(),
  loading: false,
};

const defaultEndpoint = "https://127.0.0.1:9297";
const $ = (selector) => document.querySelector(selector);
const serviceMeta = {
  S3: { label: "Simple Storage", badge: "S3", className: "badge-s3" },
  DynamoDB: { label: "DynamoDB", badge: "◈", className: "badge-dynamo" },
  SQS: { label: "Queue Service", badge: "≋", className: "badge-sqs" },
  SNS: { label: "Notifications", badge: "◉", className: "badge-sns" },
  EventBridge: { label: "EventBridge", badge: "✦", className: "badge-eventbridge" },
  CloudWatchLogs: { label: "CloudWatch Logs", badge: "▤", className: "badge-logs" },
  SecretsManager: { label: "Secrets Manager", badge: "◆", className: "badge-secrets" },
  EC2: { label: "Elastic Compute Cloud", badge: "▣", className: "badge-ec2" },
  Lambda: { label: "Lambda", badge: "λ", className: "badge-lambda" },
  APIGateway: { label: "API Gateway", badge: "API", className: "badge-blue" },
  CloudFormation: { label: "CloudFormation", badge: "CF", className: "badge-orange" },
  IAM: { label: "IAM", badge: "IAM", className: "badge-purple" },
  IAMRole: { label: "IAM Roles", badge: "R", className: "badge-purple" },
  KMS: { label: "Key Management", badge: "K", className: "badge-green" },
  Kinesis: { label: "Kinesis", badge: "K", className: "badge-blue" },
  Firehose: { label: "Kinesis Firehose", badge: "F", className: "badge-purple" },
  ECR: { label: "Container Registry", badge: "ECR", className: "badge-orange" },
  ECS: { label: "Container Service", badge: "ECS", className: "badge-blue" },
  RDS: { label: "Relational Database", badge: "RDS", className: "badge-orange" },
  SSM: { label: "Systems Manager", badge: "SSM", className: "badge-green" },
  StepFunctions: { label: "Step Functions", badge: "SFN", className: "badge-purple" },
  Route53: { label: "Route 53", badge: "53", className: "badge-blue" },
  CloudWatch: { label: "CloudWatch", badge: "CW", className: "badge-orange" },
  Athena: { label: "Athena", badge: "A", className: "badge-blue" },
  Glue: { label: "Glue", badge: "G", className: "badge-green" },
};

const serviceFields = {
  Lambda: [
    { id: "runtime", label: "Runtime", placeholder: "nodejs22.x" },
    { id: "handler", label: "Handler", placeholder: "index.handler" },
    { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role" },
    { id: "sourceCode", label: "Source code", type: "textarea", placeholder: "exports.handler = async () => ({ statusCode: 200, body: \"ok\" });" },
  ],
  Firehose: [
    { id: "bucketArn", label: "S3 bucket ARN", placeholder: "arn:aws:s3:::local-bucket" },
    { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role" },
    { id: "prefix", label: "Object prefix", placeholder: "events/" },
  ],
  CloudFormation: [{ id: "templateBody", label: "Template body", type: "textarea", placeholder: '{"Resources":{}}' }],
  Kinesis: [{ id: "shardCount", label: "Shard count", type: "number", placeholder: "1" }],
  RDS: [
    { id: "engine", label: "Engine", placeholder: "postgres" },
    { id: "dbInstanceClass", label: "Instance class", placeholder: "db.t3.micro" },
    { id: "allocatedStorage", label: "Storage (GB)", type: "number", placeholder: "20" },
    { id: "masterUsername", label: "Master username", placeholder: "admin" },
    { id: "masterUserPassword", label: "Master password", type: "password" },
  ],
  SSM: [{ id: "value", label: "Value", type: "textarea" }],
  StepFunctions: [
    { id: "definition", label: "Definition", type: "textarea", placeholder: '{"StartAt":"Pass","States":{"Pass":{"Type":"Pass","End":true}}}' },
    { id: "roleArn", label: "Role ARN", placeholder: "arn:aws:iam::000000000000:role/local-role" },
  ],
  CloudWatch: [
    { id: "metricName", label: "Metric name", placeholder: "LocalMetric" },
    { id: "namespace", label: "Namespace", placeholder: "AWS/Local" },
  ],
};

function save() {
  localStorage.setItem("emulator-endpoint", state.endpoint);
}

function apiUrl() {
  return `/api/resources?endpoint=${encodeURIComponent(state.endpoint)}`;
}

async function discoverEmulators() {
  try {
    const response = await fetch("/api/emulators");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not discover emulators.");
    const matching = payload.emulators.find((emulator) => emulator.endpoint === state.endpoint);
    if (!matching && state.endpoint === defaultEndpoint && payload.emulators.length > 0) {
      state.endpoint = payload.emulators[0].endpoint;
      save();
    }
  } catch (error) {
    console.warn("Could not discover local emulators.", error);
  }
}

async function loadResources() {
  state.loading = true;
  try {
    const response = await fetch(apiUrl());
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not reach the emulator.");
    state.resources = payload.resources;
    const visibleErrors = (payload.errors || []).filter((item) => item.service !== "Athena");
    if (visibleErrors.length) {
      showError(`Some services could not be loaded: ${visibleErrors.map((item) => item.service).join(", ")}.`);
    } else {
      document.querySelector(".api-error")?.remove();
    }
    $("#connection-label").textContent = "Connected";
    $(".status-dot").style.background = "var(--green)";
  } catch (error) {
    state.resources = [];
    $("#connection-label").textContent = "Unavailable";
    $(".status-dot").style.background = "var(--red)";
    showError(error.message);
  } finally {
    state.loading = false;
    render();
  }
}

function showError(message) {
  const existing = document.querySelector(".api-error");
  if (existing) existing.remove();
  const error = document.createElement("div");
  error.className = "api-error";
  error.textContent = message;
  $(".page-content").prepend(error);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDetailValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

function resourceCards() {
  return Object.entries(serviceMeta).map(([service, meta]) => {
    const count = state.resources.filter((resource) => resource.service === service).length;
    return `<button class="resource-card" data-service="${service}">
      <div class="resource-card-top"><span class="service-badge ${meta.className}">${meta.badge}</span><span class="resource-count">${count}</span></div>
      <h3>${meta.label}</h3><p>${service} resources</p>
    </button>`;
  }).join("");
}

function activityRows() {
  const recent = state.resources.slice(-4).reverse();
  return recent.map((resource, index) => `<div class="activity-row">
    <span class="activity-marker"></span><div class="activity-copy"><strong>${index === 0 ? "Created" : "Loaded"} ${resource.name}</strong><span>${resource.service} · ${resource.type}</span></div><span class="activity-time">${resource.created}</span>
  </div>`).join("");
}

function renderOverview() {
  $("#view-container").innerHTML = `<section>
    <div class="section-heading"><h2>Resources</h2><span class="section-meta">${state.resources.length} total</span></div>
    <div class="resource-grid">${resourceCards()}</div>
    <div class="lower-grid">
      <div class="panel"><div class="section-heading"><h2>Recent activity</h2><span class="section-meta">LOCAL</span></div><div class="activity-list">${activityRows() || '<div class="empty-state">No activity yet.</div>'}</div></div>
      <div class="panel"><div class="section-heading"><h2>Quick actions</h2></div><div class="quick-list">
        <button class="quick-action" id="quick-create"><b>＋</b>Create a resource</button>
        <button class="quick-action" data-view="resources"><b>⌕</b>Browse all resources</button>
        <button class="quick-action" id="quick-endpoint"><b>⌘</b>Configure endpoint</button>
      </div></div>
    </div>
  </section>`;
  document.querySelectorAll("[data-service]").forEach((button) => button.addEventListener("click", () => selectService(button.dataset.service)));
  $("#quick-create").addEventListener("click", openModal);
  $("#quick-endpoint").addEventListener("click", configureEndpoint);
  document.querySelector("[data-view='resources']")?.addEventListener("click", () => setView("resources"));
}

function renderResources() {
  const filtered = state.service ? state.resources.filter((resource) => resource.service === state.service) : state.resources;
  const rows = filtered.map((resource) => `<tr data-resource="${escapeHtml(resource.id)}" tabindex="0">
    <td>${escapeHtml(resource.name)}</td>
    <td>${escapeHtml(resource.service)}</td>
    <td>${escapeHtml(resource.type)}</td>
    <td>${escapeHtml(resource.created ? new Date(resource.created).toLocaleString() : "—")}</td>
    <td><span class="status-tag">${escapeHtml(resource.status || resource.state || "Active")}</span></td>
    <td><button class="delete-button" data-delete="${escapeHtml(resource.id)}" title="Delete resource" aria-label="Delete ${escapeHtml(resource.name)}">×</button></td>
  </tr>`).join("");
  $("#view-container").innerHTML = `<section class="table-wrap">
    <div class="table-toolbar"><input class="search-input" id="resource-search" placeholder="Search resources..." /><span class="section-meta">${filtered.length} ${filtered.length === 1 ? "RESOURCE" : "RESOURCES"} · ${state.service || "ALL SERVICES"}</span></div>
    <table class="resource-table"><thead><tr><th>Name</th><th>Service</th><th>Type</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody id="resource-rows">${rows}</tbody></table>
    ${rows ? "" : '<div class="empty-state"><strong>No resources found</strong>Create a resource to see it here.</div>'}
  </section>`;
  $("#resource-search").addEventListener("input", (event) => {
    const query = event.target.value.toLowerCase();
    document.querySelectorAll("#resource-rows tr").forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(query); });
  });
  document.querySelectorAll("#resource-rows tr").forEach((row) => {
    const open = () => openResourceDetail(row.dataset.resource);
    row.addEventListener("click", (event) => {
      if (!event.target.closest("[data-delete]")) open();
    });
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  });
  document.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", async () => {
    const resource = state.resources.find((item) => item.id === button.dataset.delete);
    if (!resource) return;
    button.disabled = true;
    try {
      const response = await fetch(apiUrl(), { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(resource) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not delete the resource.");
      await loadResources();
    } catch (error) {
      button.disabled = false;
      showError(error.message);
    }
  }));
}

function renderActivity() {
  $("#view-container").innerHTML = `<div class="panel"><div class="section-heading"><h2>Activity log</h2><span class="section-meta">LOCAL SESSION</span></div><div class="activity-list">${activityRows() || '<div class="empty-state">No activity yet.</div>'}</div></div>`;
}

function openResourceDetail(resourceId) {
  const resource = state.resources.find((item) => item.id === resourceId);
  if (!resource) return;
  state.selectedResourceId = resourceId;
  const meta = serviceMeta[resource.service];
  const excluded = new Set(["id", "service", "name", "type", "status", "created"]);
  const details = Object.entries(resource)
    .filter(([key, value]) => !excluded.has(key) && value !== undefined)
    .map(([key, value]) => `<div class="detail-row"><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(formatDetailValue(value))}</dd></div>`)
    .join("");
  $("#resource-detail").innerHTML = `
    <div class="detail-header">
      <button class="detail-close" id="detail-close" aria-label="Close resource details">×</button>
      <div class="detail-service">
        <span class="service-badge ${escapeHtml(meta?.className || "badge-blue")}">${escapeHtml(meta?.badge || resource.service.slice(0, 3))}</span>
        <span>${escapeHtml(resource.service)} · ${escapeHtml(resource.type)}</span>
      </div>
      <h2 id="detail-title">${escapeHtml(resource.name)}</h2>
      <span class="status-tag">${escapeHtml(resource.status || resource.state || "Active")}</span>
    </div>
    <div class="detail-content">
      <div class="detail-section">
        <div class="detail-section-heading"><h3>Overview</h3><button class="copy-button" data-copy="${escapeHtml(resource.name)}">Copy name</button></div>
        <dl class="detail-list">
          <div class="detail-row"><dt>Resource ID</dt><dd>${escapeHtml(resource.id)}</dd></div>
          <div class="detail-row"><dt>Service</dt><dd>${escapeHtml(resource.service)}</dd></div>
          <div class="detail-row"><dt>Type</dt><dd>${escapeHtml(resource.type)}</dd></div>
          <div class="detail-row"><dt>Created</dt><dd>${escapeHtml(resource.created ? new Date(resource.created).toLocaleString() : "Unknown")}</dd></div>
        </dl>
      </div>
      ${details ? `<div class="detail-section"><div class="detail-section-heading"><h3>Resource data</h3></div><dl class="detail-list">${details}</dl></div>` : ""}
      ${(resource.service === "S3" || resource.service === "DynamoDB") ? `
        <div class="detail-section resource-content-section">
          <div class="detail-section-heading">
            <h3>${resource.service === "S3" ? "Objects" : "Table items"}</h3>
            <button class="copy-button" id="detail-content-refresh">Refresh</button>
          </div>
          <div id="detail-resource-content" class="resource-content-loading">Loading ${resource.service === "S3" ? "objects" : "table items"}…</div>
        </div>` : ""}
    </div>
    <div class="detail-footer">
      <button class="secondary-button" id="detail-close-footer">Close</button>
      <button class="danger-button" id="detail-delete" data-delete-resource="${escapeHtml(resource.id)}">Delete resource</button>
    </div>`;
  $("#detail-backdrop").classList.remove("hidden");
  $("#detail-close").addEventListener("click", closeResourceDetail);
  $("#detail-close-footer").addEventListener("click", closeResourceDetail);
  $(".copy-button").addEventListener("click", async (event) => {
    await navigator.clipboard?.writeText(event.currentTarget.dataset.copy);
    event.currentTarget.textContent = "Copied";
  });
  if (resource.service === "S3" || resource.service === "DynamoDB") {
    const loadContent = () => loadResourceContent(resource);
    $("#detail-content-refresh")?.addEventListener("click", loadContent);
    loadContent();
  }
  $("#detail-delete").addEventListener("click", async (event) => {
    if (!window.confirm(`Delete ${resource.name}?`)) return;
    event.currentTarget.disabled = true;
    try {
      const response = await fetch(apiUrl(), { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(resource) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not delete the resource.");
      closeResourceDetail();
      await loadResources();
    } catch (error) {
      event.currentTarget.disabled = false;
      showError(error.message);
    }
  });
}

function closeResourceDetail() {
  state.selectedResourceId = null;
  $("#detail-backdrop").classList.add("hidden");
}

function renderObjectList(payload) {
  if (!payload.objects.length) {
    return '<div class="content-empty">This bucket has no objects.</div>';
  }
  return `<div class="object-list">${payload.objects.map((object) => `
    <article class="object-card">
      <div class="object-card-heading">
        <strong>${escapeHtml(object.key)}</strong>
        <span>${typeof object.size === "number" ? escapeHtml(formatBytes(object.size)) : "—"}</span>
      </div>
      <div class="object-meta">${escapeHtml(object.lastModified ? new Date(object.lastModified).toLocaleString() : "Unknown date")} · ${escapeHtml(object.storageClass || "STANDARD")}</div>
      ${object.preview !== undefined ? `<pre class="object-preview">${escapeHtml(object.preview)}</pre>` : ""}
    </article>`).join("")}</div>${payload.isTruncated ? '<div class="content-empty">Showing the first 100 objects.</div>' : ""}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderTableItems(payload) {
  if (!payload.items.length) {
    return '<div class="content-empty">This table has no items.</div>';
  }
  return `<div class="table-items">${payload.items.map((item, index) => `
    <article class="table-item-card">
      <div class="table-item-heading"><strong>Item ${index + 1}</strong></div>
      <pre class="object-preview">${escapeHtml(JSON.stringify(item, null, 2))}</pre>
    </article>`).join("")}</div>${payload.count >= 1000 ? '<div class="content-empty">Showing the first 1,000 items.</div>' : ""}`;
}

async function loadResourceContent(resource) {
  const container = $("#detail-resource-content");
  if (!container) return;
  container.className = "resource-content-loading";
  container.textContent = `Loading ${resource.service === "S3" ? "objects" : "table items"}…`;
  try {
    const query = `endpoint=${encodeURIComponent(state.endpoint)}&service=${encodeURIComponent(resource.service)}&name=${encodeURIComponent(resource.name)}`;
    const response = await fetch(`/api/resource-detail?${query}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load resource data.");
    container.className = "";
    container.innerHTML = payload.kind === "objects" ? renderObjectList(payload) : renderTableItems(payload);
  } catch (error) {
    container.className = "content-error";
    container.textContent = error.message;
  }
}

function render() {
  const title = state.service ? serviceMeta[state.service].label : state.view === "overview" ? "Overview" : state.view === "activity" ? "Activity" : "All resources";
  $("#page-title").textContent = title;
  $("#breadcrumb-current").textContent = title;
  $("#page-description").textContent = state.service ? `Browse and manage your local ${serviceMeta[state.service].label.toLowerCase()} resources.` : "Manage your emulated AWS resources from one place.";
  $("#endpoint-value").textContent = state.endpoint;
  if (state.view === "overview" && !state.service) renderOverview();
  else if (state.view === "activity") renderActivity();
  else renderResources();
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === state.view && !state.service));
  document.querySelectorAll(".service-item").forEach((item) => item.classList.toggle("active", item.dataset.service === state.service));
}

function setView(view) { state.view = view; state.service = null; render(); }
function selectService(service) { state.view = "resources"; state.service = service; render(); }
function openModal() {
  $("#modal-backdrop").classList.remove("hidden");
  $("#resource-name").focus();
  toggleEc2Fields();
}
function closeModal() {
  $("#modal-backdrop").classList.add("hidden");
  $("#form-error").textContent = "";
  $("#resource-name").value = "";
}
function toggleEc2Fields() {
  $("#ec2-fields").classList.toggle("hidden", $("#resource-service").value !== "EC2");
}

function renderServiceFields() {
  const service = $("#resource-service").value;
  const fields = serviceFields[service] || [];
  $("#dynamic-fields").innerHTML = fields.map((field) => {
    const control = field.type === "textarea"
      ? `<textarea data-field="${field.id}" placeholder="${field.placeholder || ""}"></textarea>`
      : `<input data-field="${field.id}" type="${field.type || "text"}" placeholder="${field.placeholder || ""}" />`;
    return `<label class="field-label" for="field-${field.id}">${field.label}</label>${control}`;
  }).join("");
  toggleEc2Fields();
}
function configureEndpoint() {
  const endpoint = window.prompt("Emulator endpoint", state.endpoint);
  if (endpoint?.trim()) { state.endpoint = endpoint.trim().replace(/\/$/, ""); save(); loadResources(); }
}

document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => setView(item.dataset.view)));
document.querySelectorAll(".service-item").forEach((item) => item.addEventListener("click", () => selectService(item.dataset.service)));
$("#create-button").addEventListener("click", openModal);
$("#endpoint-button")?.addEventListener("click", configureEndpoint);
$("#modal-close").addEventListener("click", closeModal);
$("#resource-service").addEventListener("change", toggleEc2Fields);
$("#resource-service").addEventListener("change", renderServiceFields);
$("#modal-backdrop").addEventListener("click", (event) => { if (event.target.id === "modal-backdrop") closeModal(); });
$("#detail-backdrop").addEventListener("click", (event) => { if (event.target.id === "detail-backdrop") closeResourceDetail(); });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#detail-backdrop").classList.contains("hidden")) closeResourceDetail();
});
$("#modal-create").addEventListener("click", async () => {
  const name = $("#resource-name").value.trim();
  const service = $("#resource-service").value;
  if (!name) { $("#form-error").textContent = "Enter a resource name."; return; }
  $("#modal-create").disabled = true;
  $("#modal-create").textContent = "Creating…";
  try {
    const body = { service, name };
    document.querySelectorAll("#dynamic-fields [data-field]").forEach((field) => {
      body[field.dataset.field] = field.value.trim();
    });
    if (service === "EC2") {
      body.imageId = $("#resource-image-id").value.trim();
      body.instanceType = $("#resource-instance-type").value.trim();
      if (!/^ami-[0-9a-f]+$/i.test(body.imageId)) {
        $("#form-error").textContent = "Enter a valid AMI ID, for example ami-12345678.";
        return;
      }
    }
    if (service === "SecretsManager") body.value = window.prompt("Secret value (optional)", "") || "";
    const response = await fetch(apiUrl(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not create the resource.");
    closeModal();
    await loadResources();
    selectService(service);
  } catch (error) {
    $("#form-error").textContent = error.message;
  } finally {
    $("#modal-create").disabled = false;
    $("#modal-create").textContent = "Create resource";
  }
});
$("#refresh-button").addEventListener("click", () => {
  const button = $("#refresh-button"); button.textContent = "…"; $("#connection-label").textContent = "Refreshing";
  loadResources().finally(() => { button.textContent = "↻"; });
});

render();
renderServiceFields();
discoverEmulators().then(loadResources);
