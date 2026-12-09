import { useEffect, useRef, useState } from "react";
import {
  ShieldCheck, Cpu, Activity, DollarSign, MessageSquare,
  Play, AlertTriangle, RefreshCw, Download, CheckCircle2, Lock
} from "lucide-react";
import { apiGet, apiPost, BILLING_CSV_URL } from "./api";

export default function App() {
  const [tab, setTab] = useState("studio");
  const [brand, setBrand] = useState("msp"); // 'msp' or 'acme' (white-label toggle)
  const [tenantId, setTenantId] = useState("acme");
  const [connectorId, setConnectorId] = useState("stripe-slack-01");
  const [prompt, setPrompt] = useState(
    "When john@acme.com has a Stripe invoice payment_failed over $50 using key sk_live_98x77abc, post an urgent alert to #ops-alerts on Slack."
  );

  const [resolved, setResolved] = useState(null);
  const [activeConnector, setActiveConnector] = useState(null);
  const [slackMessages, setSlackMessages] = useState([]);
  const [billing, setBilling] = useState({ markup_percent: 30, tenants: [], recent_events: [] });
  const [loading, setLoading] = useState("");
  const [toast, setToast] = useState("");

  // Refs so the polling interval always sees the latest selection / timer
  const connectorIdRef = useRef(connectorId);
  const toastTimer = useRef(null);
  useEffect(() => {
    connectorIdRef.current = connectorId;
  }, [connectorId]);

  const notify = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  };

  const refreshData = async () => {
    try {
      const [cRes, sRes, bRes] = await Promise.all([
        apiGet("/api/connectors"),
        apiGet("/mock-saas/slack/messages"),
        apiGet("/api/billing/summary"),
      ]);
      const list = cRes.connectors || [];
      if (list.length > 0) {
        const match = list.find((c) => c.connector_id === connectorIdRef.current);
        setActiveConnector(match || list[0]);
      }
      setSlackMessages(sRes.messages || []);
      setBilling(bRes);
    } catch {
      // Backend not running yet
    }
  };

  useEffect(() => {
    refreshData();
    const id = setInterval(refreshData, 3000);
    return () => {
      clearInterval(id);
      clearTimeout(toastTimer.current);
    };
  }, []);

  const handleResolve = async () => {
    setLoading("Sanitizing PII with Bedrock Guardrails & resolving API schemas...");
    try {
      const data = await apiPost("/api/resolve-intent", {
        tenant_id: tenantId,
        connector_id: connectorId,
        prompt,
      });
      setResolved(data);
      notify("Intent resolved & PII redacted cleanly.");
    } catch (e) {
      notify(`Error: ${e.message}`);
    } finally {
      setLoading("");
    }
  };

  const handleBuildDeploy = async () => {
    setLoading("Strands Agent generating code -> Nova Act verifying -> CloudFormation deploying...");
    try {
      const data = await apiPost("/api/build-and-deploy", {
        tenant_id: tenantId,
        connector_id: connectorId,
        resolved_spec: resolved,
      });
      setActiveConnector(data);
      notify("Microservice verified & deployed to isolated AWS stack!");
      refreshData();
    } catch (e) {
      notify(`Error: ${e.message}`);
    } finally {
      setLoading("");
    }
  };

  const handleTriggerWebhook = async (simulateDrift = false) => {
    setLoading(simulateDrift ? "Sending drifted API payload..." : "Sending Stripe webhook...");
    try {
      const res = await apiPost("/api/trigger-webhook", {
        tenant_id: tenantId,
        connector_id: connectorId,
        simulate_schema_drift: simulateDrift,
      });
      notify(`Webhook result: ${res.status || res.status_code}`);
      refreshData();
    } catch (e) {
      notify(`Error: ${e.message}`);
    } finally {
      setLoading("");
    }
  };

  const handleExpireToken = async () => {
    try {
      await apiPost("/api/simulate-token-expiry");
      notify("Target SaaS rotated its key! Next webhook will hit 401 Unauthorized.");
      refreshData();
    } catch (e) {
      notify(`Error: ${e.message}`);
    }
  };

  const handleHeal = async () => {
    setLoading("Guardian Agent diagnosing DLQ & self-healing...");
    try {
      const res = await apiPost(`/api/guardian/heal/${tenantId}/${connectorId}`);
      notify(`Guardian Action: ${res.action || res.message}`);
      refreshData();
    } catch (e) {
      notify(`Error: ${e.message}`);
    } finally {
      setLoading("");
    }
  };

  const accent = brand === "msp" ? "from-cyan-500 to-blue-600" : "from-emerald-500 to-teal-600";

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      {/* Top White-Label Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${accent} flex items-center justify-center font-bold`}>
              {brand === "msp" ? "A" : "AC"}
            </div>
            <div>
              <h1 className="font-semibold text-base leading-tight">
                {brand === "msp" ? "AegisMSP Autonomous iPaaS" : "Acme Corp — Managed Integrations"}
              </h1>
              <p className="text-xs text-slate-400">Powered by AWS Bedrock, Strands Agents, Nova Act & CloudFormation</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-xs rounded-lg px-3 py-2 text-slate-200"
            >
              <option value="msp">View: MSP Admin Portal</option>
              <option value="acme">View: Acme Corp (White-Label Client)</option>
            </select>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-6 flex gap-6 text-sm border-t border-slate-800/60">
          {[
            { id: "studio", label: "Connector Studio", icon: Cpu },
            { id: "guardian", label: "Guardian & Self-Healing", icon: ShieldCheck },
            { id: "billing", label: "Usage & Billing", icon: DollarSign },
            { id: "slack", label: `Mock Slack Inbox (${slackMessages.length})`, icon: MessageSquare },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 py-3 border-b-2 transition ${
                tab === id
                  ? "border-cyan-400 text-cyan-300 font-medium"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {loading && (
          <div className="bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" /> {loading}
          </div>
        )}
        {toast && (
          <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 px-4 py-3 rounded-xl text-sm">
            {toast}
          </div>
        )}

        {/* TAB 1: CONNECTOR STUDIO */}
        {tab === "studio" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold">1. Describe Your Integration</h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={tenantId}
                  onChange={(e) => setTenantId(e.target.value)}
                  placeholder="Tenant ID"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  value={connectorId}
                  onChange={(e) => setConnectorId(e.target.value)}
                  placeholder="Connector ID"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-slate-200"
              />
              <div className="flex gap-3">
                <button
                  onClick={handleResolve}
                  className={`px-4 py-2.5 rounded-xl bg-gradient-to-r ${accent} text-sm font-medium flex items-center gap-2`}
                >
                  <Lock className="w-4 h-4" /> Sanitize & Resolve Schema
                </button>
                {resolved && (
                  <button
                    onClick={handleBuildDeploy}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-medium flex items-center gap-2"
                  >
                    <Play className="w-4 h-4" /> Build, Verify (Nova Act) & Deploy
                  </button>
                )}
              </div>

              {resolved && (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-400 font-medium">Bedrock Guardrails Active</span>
                    <span className="bg-emerald-500/15 text-emerald-300 px-2 py-0.5 rounded">
                      {resolved.guardrail_status}
                    </span>
                  </div>
                  <p className="text-slate-400">
                    Sanitized Prompt: <span className="text-slate-200">{resolved.sanitized_prompt}</span>
                  </p>
                  <pre className="text-cyan-300 overflow-x-auto pt-2">
                    {JSON.stringify(resolved.intent, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold">2. Autonomous Pipeline & Generated Lambda</h2>
              <div className="flex items-center justify-between text-xs bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="px-2 py-1 rounded bg-indigo-500/20 text-indigo-300">Stripe Webhook</span>
                <span>→</span>
                <span className="px-2 py-1 rounded bg-amber-500/20 text-amber-300">SQS + DLQ</span>
                <span>→</span>
                <span className="px-2 py-1 rounded bg-cyan-500/20 text-cyan-300">Isolated Lambda</span>
                <span>→</span>
                <span className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300">Slack API</span>
              </div>

              {activeConnector ? (
                <>
                  <div className="space-y-1 text-xs bg-slate-950 p-3 rounded-xl border border-slate-800">
                    {activeConnector.build_logs?.map((l, i) => (
                      <div key={i} className="text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> {l}
                      </div>
                    ))}
                  </div>
                  <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-300 max-h-64 overflow-y-auto">
                    {activeConnector.code}
                  </pre>
                </>
              ) : (
                <p className="text-sm text-slate-400">
                  Resolve a prompt and click Deploy to generate and verify your microservice.
                </p>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: GUARDIAN & SELF-HEALING */}
        {tab === "guardian" && (
          <div className="space-y-6">
            {!activeConnector ? (
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center text-slate-400">
                Deploy a connector in Connector Studio first to test live self-healing.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                    <div className="text-xs text-slate-400">Connector Health</div>
                    <div
                      className={`text-lg font-semibold mt-1 ${
                        activeConnector.health === "HEALTHY" ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {activeConnector.health}
                    </div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                    <div className="text-xs text-slate-400">SQS Dead-Letter Queue (Trapped Events)</div>
                    <div className="text-lg font-semibold mt-1 text-amber-300">
                      {activeConnector.dlq_messages?.length || 0} held (0% Data Loss)
                    </div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                    <div className="text-xs text-slate-400">Secrets Manager Token</div>
                    <div className="text-lg font-semibold mt-1 text-cyan-300">
                      Secret Version v{activeConnector.token_version}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <h3 className="font-semibold flex items-center gap-2">
                    <Activity className="w-4 h-4 text-cyan-400" /> Live Resilience & Failure Simulation Controls
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={() => handleTriggerWebhook(false)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm"
                    >
                      1. Send Normal Stripe Webhook
                    </button>
                    <button
                      onClick={handleExpireToken}
                      className="px-4 py-2 rounded-xl bg-amber-600/80 hover:bg-amber-600 text-sm flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4" /> 2A. Simulate Expired Token (401)
                    </button>
                    <button
                      onClick={() => handleTriggerWebhook(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-sm flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4" /> 2B. Simulate API Schema Change (KeyError)
                    </button>
                    <button
                      onClick={handleHeal}
                      className={`px-4 py-2 rounded-xl bg-gradient-to-r ${accent} text-sm font-medium flex items-center gap-2`}
                    >
                      <ShieldCheck className="w-4 h-4" /> 3. Trigger Autonomous Guardian Heal & DLQ Redrive
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-3">
                  <h3 className="font-semibold">Autonomous Self-Healing Audit Log</h3>
                  {!activeConnector.healing_history?.length ? (
                    <p className="text-sm text-slate-400">
                      No incidents yet. Simulate an expired token or schema drift above to watch Guardian heal it.
                    </p>
                  ) : (
                    activeConnector.healing_history.map((h, i) => (
                      <div key={i} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-emerald-400">
                            {h.action} — Replayed {h.replayed} SQS event(s)
                          </span>
                          <span className="text-slate-500">{h.timestamp}</span>
                        </div>
                        {h.steps?.map((s, j) => (
                          <div key={j} className="text-slate-300">{s}</div>
                        ))}
                        {h.code_diff && (
                          <div className="mt-2 p-2 rounded bg-slate-900 font-mono text-[11px]">
                            <div className="text-rose-400">- {h.code_diff.before}</div>
                            <div className="text-emerald-400">+ {h.code_diff.after}</div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: USAGE & BILLING */}
        {tab === "billing" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Per-Tenant Usage Metering (AWS Billing Conductor Format)</h2>
                <p className="text-xs text-slate-400">
                  Applies {billing.markup_percent}% Managed Service Margin over exact AWS consumption.
                </p>
              </div>
              <a
                href={BILLING_CSV_URL}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-2"
              >
                <Download className="w-4 h-4" /> Export Pro Forma CSV
              </a>
            </div>

            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2">Tenant (Billing Group)</th>
                  <th>Executions</th>
                  <th>AI Self-Heals</th>
                  <th>Raw AWS Cost</th>
                  <th>MSP Margin</th>
                  <th>Billable Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {billing.tenants.map((t) => (
                  <tr key={t.tenant_id}>
                    <td className="py-3 font-medium text-cyan-300">{t.tenant_id}</td>
                    <td>{t.executions}</td>
                    <td>{t.self_heals}</td>
                    <td>${t.raw_aws_cost_usd.toFixed(5)}</td>
                    <td className="text-emerald-400">+${t.msp_margin_usd.toFixed(5)}</td>
                    <td className="font-semibold">${t.billable_amount_usd.toFixed(5)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: MOCK SLACK INBOX (NOVA ACT TARGET) */}
        {tab === "slack" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold">#ops-alerts — Live Receiver (Nova Act Verification Target)</h2>
            {slackMessages.length === 0 ? (
              <p className="text-sm text-slate-400">
                No alerts received yet. Trigger a Stripe webhook to see live delivery.
              </p>
            ) : (
              slackMessages.map((m, i) => (
                <div
                  key={m.id ?? i}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex justify-between items-start"
                >
                  <div>
                    <div className="text-xs text-cyan-400 font-medium">{m.channel} • Event {m.id}</div>
                    <div className="text-sm text-slate-200 mt-1">{m.text}</div>
                  </div>
                  <span className="text-xs text-slate-500">{m.timestamp}</span>
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}