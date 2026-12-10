import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Cpu,
  ShieldCheck,
  ShieldAlert,
  DollarSign,
  MessageSquare,
  Lock,
  Play,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Send,
  Copy,
  Check,
  Trash2,
  Wrench,
  KeyRound,
  Terminal,
  Sparkles,
  Layers,
  Activity,
  Database,
  Server,
  Zap,
  Hash,
  Clock,
  Code2,
  Eye,
  Radio,
  X,
  Sliders,
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const PROMPT_PRESETS = [
  {
    id: 'stripe-pii',
    label: 'Stripe Failed Payment (with PII)',
    tenant: 'acme',
    connector: 'stripe-slack-01',
    prompt:
      'When john@acme.com has a Stripe invoice payment_failed over $50 using key sk_live_98x77abc, post an urgent alert to #ops-alerts on Slack.',
  },
  {
    id: 'stripe-enterprise',
    label: 'High-Value Billing > $250',
    tenant: 'globex',
    connector: 'billing-vip-02',
    prompt:
      'When billing@globex.io triggers a Stripe invoice.payment_failed over $250 with token sk_live_44zz91qw, send a critical alert to #finance-war-room on Slack.',
  },
  {
    id: 'github-ops',
    label: 'GitHub Incident Escalation',
    tenant: 'acme',
    connector: 'github-ops-03',
    prompt:
      'Whenever a critical GitHub issue is opened by ops@acme.com (token ghp_9283abx771), dispatch an urgent alert to #eng-incidents on Slack.',
  },
];

function renderHighlightedPrompt(text) {
  if (!text) return null;
  const parts = text.split(/(\[(?:EMAIL|API_KEY|PHONE)_REDACTED\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[') && part.endsWith('_REDACTED]')) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300"
        >
          <Lock className="h-2.5 w-2.5" />
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState('studio');
  const [portalView, setPortalView] = useState('msp_admin');

  // Connector Studio form state
  const [tenantId, setTenantId] = useState(PROMPT_PRESETS[0].tenant);
  const [connectorId, setConnectorId] = useState(PROMPT_PRESETS[0].connector);
  const [prompt, setPrompt] = useState(PROMPT_PRESETS[0].prompt);
  const [resolvedSpec, setResolvedSpec] = useState(null);
  const [deployedResult, setDeployedResult] = useState(null);

  // Live backend state
  const [backendOnline, setBackendOnline] = useState(true);
  const [platformState, setPlatformState] = useState({
    demo_mode: true,
    active_slack_token: 'valid-token-v1',
    connectors: [],
    dlq_messages: [],
    slack_inbox: [],
    incident_logs: [],
  });
  const [usageData, setUsageData] = useState(null);

  // UI interactions
  const [loadingAction, setLoadingAction] = useState('');
  const [toasts, setToasts] = useState([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedSlackChannel, setSelectedSlackChannel] = useState('ALL');
  const [codeTab, setCodeTab] = useState('code'); // 'code' | 'logs' | 'resources'

  const scopedTenant = portalView === 'msp_admin' ? '' : tenantId;

  const pushToast = useCallback((type, title, detail) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [{ id, type, title, detail }, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const fetchPlatformData = useCallback(async () => {
    try {
      const qs = scopedTenant ? `?tenant_id=${encodeURIComponent(scopedTenant)}` : '';
      const [stateRes, usageRes] = await Promise.all([
        fetch(`${API_BASE}/api/state${qs}`),
        fetch(`${API_BASE}/api/usage${qs}`),
      ]);
      if (stateRes.ok) {
        const s = await stateRes.json();
        setPlatformState(s);
        setBackendOnline(true);
      }
      if (usageRes.ok) {
        const u = await usageRes.json();
        setUsageData(u);
      }
    } catch {
      setBackendOnline(false);
    }
  }, [scopedTenant]);

  useEffect(() => {
    fetchPlatformData();
    const timer = setInterval(fetchPlatformData, 3000);
    return () => clearInterval(timer);
  }, [fetchPlatformData]);

  const applyPreset = (preset) => {
    setTenantId(preset.tenant);
    setConnectorId(preset.connector);
    setPrompt(preset.prompt);
    setResolvedSpec(null);
    pushToast('info', 'Template Loaded', `Loaded "${preset.label}" into Connector Studio.`);
  };

  const handleResolveIntent = async () => {
    setLoadingAction('resolve');
    try {
      const res = await fetch(`${API_BASE}/api/intent/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: tenantId, connector_id: connectorId, prompt }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setResolvedSpec(data);
      pushToast(
        'success',
        'Guardrail & Schema Resolved',
        `Masked ${data.redactions.length} secret(s) and locked ${data.intent.source_app.toUpperCase()} -> ${data.intent.target_app.toUpperCase()} contract.`
      );
      await fetchPlatformData();
    } catch (err) {
      pushToast('error', 'Intent Resolution Failed', err.message);
    } finally {
      setLoadingAction('');
    }
  };

  const handleBuildAndDeploy = async () => {
    setLoadingAction('deploy');
    try {
      const res = await fetch(`${API_BASE}/api/connectors/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: tenantId,
          connector_id: connectorId,
          prompt,
          resolved_spec: resolvedSpec,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setResolvedSpec(data.resolved);
      setDeployedResult(data);
      setCodeTab('logs');
      pushToast(
        'success',
        'Stack Provisioned & Verified',
        `${data.deployment.stack_name} reached ${data.deployment.status} after passing Nova Act verification.`
      );
      await fetchPlatformData();
    } catch (err) {
      pushToast('error', 'Build / Deploy Failed', err.message);
    } finally {
      setLoadingAction('');
    }
  };

  const handleSimulateEvent = async (cTenant, cId, scenario) => {
    setLoadingAction(`sim-${cTenant}-${cId}-${scenario}`);
    try {
      const res = await fetch(`${API_BASE}/api/simulate/send-event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: cTenant, connector_id: cId, scenario }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);

      if (data.status === 'DELIVERED') {
        pushToast('success', 'Webhook Delivered', `Event ${data.event_id} delivered cleanly to Slack.`);
      } else if (data.status === 'SKIPPED_DUPLICATE') {
        pushToast('info', 'Idempotency Triggered', data.message);
      } else {
        pushToast(
          'error',
          `Incident Trapped in SQS DLQ (${data.error_type})`,
          `${data.error_msg} — Event ${data.event_id} preserved with 0% loss.`
        );
      }
      await fetchPlatformData();
    } catch (err) {
      pushToast('error', 'Simulation Error', err.message);
    } finally {
      setLoadingAction('');
    }
  };

  const handleGuardianHeal = async (cTenant, cId, type) => {
    setLoadingAction(`heal-${cTenant}-${cId}-${type}`);
    const endpoint = type === 'auth' ? '/api/guardian/heal-auth' : '/api/guardian/heal-schema';
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: cTenant, connector_id: cId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      pushToast(
        'success',
        `Guardian ${data.action} Complete`,
        `Replayed ${data.replayed_count} trapped DLQ event(s) with 0% data loss.`
      );
      await fetchPlatformData();
    } catch (err) {
      pushToast('error', 'Guardian Healing Failed', err.message);
    } finally {
      setLoadingAction('');
    }
  };

  const handleClearSlack = async () => {
    try {
      await fetch(`${API_BASE}/mock-saas/slack/messages`, { method: 'DELETE' });
      pushToast('info', 'Workspace Cleared', 'Cleared all simulated Slack messages.');
      await fetchPlatformData();
    } catch (err) {
      pushToast('error', 'Clear Failed', err.message);
    }
  };

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const activeConnector =
    platformState.connectors.find((c) => c.tenant_id === tenantId && c.connector_id === connectorId) ||
    platformState.connectors[0];

  const dlqCount = platformState.dlq_messages.length;
  const slackCount = platformState.slack_inbox.length;
  const totalCost = usageData?.summary?.total_cost_usd ?? 0;

  // Derived pipeline stage for stepper
  const studioStage = activeConnector || deployedResult ? 3 : resolvedSpec ? 2 : 1;

  // Derived Slack channels list
  const slackChannels = useMemo(() => {
    const base = new Set(['#ops-alerts']);
    platformState.connectors.forEach((c) => {
      if (c.intent?.target_channel) base.add(c.intent.target_channel);
    });
    platformState.slack_inbox.forEach((m) => {
      if (m.channel) base.add(m.channel);
    });
    return Array.from(base);
  }, [platformState.connectors, platformState.slack_inbox]);

  const visibleSlackMessages = useMemo(() => {
    if (selectedSlackChannel === 'ALL') return platformState.slack_inbox;
    return platformState.slack_inbox.filter((m) => m.channel === selectedSlackChannel);
  }, [platformState.slack_inbox, selectedSlackChannel]);

  // Derived FinOps service breakdown
  const finopsBreakdown = useMemo(() => {
    const rows = usageData?.by_connector || [];
    const rates = usageData?.unit_rates || {
      api_gateway: 0.000001,
      lambda: 0.0000002,
      sqs: 0.0000004,
      bedrock: 0.0018,
    };
    const totals = rows.reduce(
      (acc, r) => {
        acc.bedrock += r.bedrock_calls * rates.bedrock;
        acc.api += r.api_calls * rates.api_gateway;
        acc.sqs += r.sqs_messages * rates.sqs;
        acc.lambda += r.lambda_invocations * rates.lambda;
        return acc;
      },
      { bedrock: 0, api: 0, sqs: 0, lambda: 0 }
    );
    const grand = totals.bedrock + totals.api + totals.sqs + totals.lambda || 1;
    return [
      { label: 'Amazon Bedrock (Nova)', value: totals.bedrock, pct: (totals.bedrock / grand) * 100, color: 'bg-violet-500' },
      { label: 'AWS API Gateway', value: totals.api, pct: (totals.api / grand) * 100, color: 'bg-cyan-400' },
      { label: 'Amazon SQS + DLQ', value: totals.sqs, pct: (totals.sqs / grand) * 100, color: 'bg-amber-400' },
      { label: 'AWS Lambda (Py 3.12)', value: totals.lambda, pct: (totals.lambda / grand) * 100, color: 'bg-emerald-400' },
    ];
  }, [usageData]);

  const navItems = [
    {
      id: 'studio',
      label: 'Connector Studio',
      sub: 'Prompt to CloudFormation',
      icon: Cpu,
      accent: 'text-cyan-400',
    },
    {
      id: 'guardian',
      label: 'Guardian Ops',
      sub: 'Day-2 Self-Healing',
      icon: dlqCount > 0 ? ShieldAlert : ShieldCheck,
      accent: dlqCount > 0 ? 'text-rose-400' : 'text-emerald-400',
      badge: dlqCount,
      badgeTone: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    },
    {
      id: 'billing',
      label: 'FinOps & Billing',
      sub: 'Per-Tenant Metering',
      icon: DollarSign,
      accent: 'text-violet-400',
    },
    {
      id: 'slack',
      label: 'Slack Workspace',
      sub: 'Live Target Inbox',
      icon: MessageSquare,
      accent: 'text-amber-400',
      badge: slackCount,
      badgeTone: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    },
  ];

  const activeCode = activeConnector?.code || deployedResult?.code || '';
  const activeLogs = activeConnector?.build_logs || deployedResult?.build_logs || [];

  return (
    <div className="relative min-h-screen bg-[#05070e] text-slate-100 aurora-bg">
      {/* Subtle Dot Grid Layer */}
      <div className="pointer-events-none fixed inset-0 bg-grid-pattern opacity-45" />

      <div className="relative z-10 flex min-h-screen flex-col lg:flex-row">
        {/* LEFT COMMAND SIDEBAR */}
        <aside className="flex w-full flex-col justify-between border-b border-white/[0.07] bg-[#070b16]/90 backdrop-blur-xl lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="p-5">
            {/* Brand Header */}
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 shadow-lg shadow-cyan-500/25">
                  <Zap className="h-5 w-5 text-white" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#070b16] bg-emerald-400" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h1 className="font-display text-base font-bold tracking-tight text-white">AegisMSP</h1>
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                      iPaaS
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Autonomous AWS Control Plane</p>
                </div>
              </div>
            </div>

            {/* Scope Selector */}
            <div className="mb-6 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1">
                  <Sliders className="h-3 w-3 text-cyan-400" /> Portal Scope
                </span>
                <span className="font-mono text-emerald-400">us-east-1</span>
              </div>
              <select
                value={portalView}
                onChange={(e) => setPortalView(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#050811] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="msp_admin">MSP Admin (All Tenants)</option>
                <option value="tenant_view">Scoped Tenant: {tenantId}</option>
              </select>
            </div>

            {/* Navigation */}
            <nav className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`group relative flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all duration-200 ${
                      isActive
                        ? 'bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-transparent text-white ring-1 ring-cyan-400/30'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
                    )}
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? item.accent : 'text-slate-500 group-hover:text-slate-300'}`} />
                      <div className="truncate">
                        <div className="truncate text-xs font-semibold">{item.label}</div>
                        <div className="hidden truncate text-[10px] text-slate-500 lg:block">{item.sub}</div>
                      </div>
                    </div>
                    {item.badge > 0 && (
                      <span className={`ml-2 shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${item.badgeTone}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Telemetry Card */}
          <div className="hidden border-t border-white/[0.07] p-5 lg:block">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <Radio className={`h-3.5 w-3.5 ${backendOnline ? 'text-emerald-400 animate-pulse' : 'text-rose-400'}`} />
                  {backendOnline ? 'Engine Connected' : 'Backend Offline'}
                </span>
                <span className="font-mono text-[10px] text-slate-500">v1.0</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-[#050811] p-2">
                  <div className="font-display text-sm font-bold text-white">
                    {platformState.connectors.length}
                  </div>
                  <div className="text-[10px] text-slate-500">Stacks</div>
                </div>
                <div className="rounded-lg bg-[#050811] p-2">
                  <div className={`font-display text-sm font-bold ${dlqCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {dlqCount}
                  </div>
                  <div className="text-[10px] text-slate-500">In DLQ</div>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px]">
                <span className="text-slate-500">Metered Spend</span>
                <span className="font-mono font-semibold text-emerald-400">${totalCost.toFixed(6)}</span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {['Bedrock Nova', 'Strands', 'Nova Act', 'CFN'].map((chip) => (
                <span
                  key={chip}
                  className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-0.5 text-[10px] text-slate-400"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>
        </aside>

        {/* MAIN WORKSPACE AREA */}
        <div className="flex-1 min-w-0">
          {/* Top Context Bar */}
          <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] bg-[#05070e]/80 px-6 py-4 backdrop-blur-xl">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-white">
                  {activeTab === 'studio' && 'Connector Studio'}
                  {activeTab === 'guardian' && 'Guardian Autonomous Ops'}
                  {activeTab === 'billing' && 'FinOps & Tenant Billing'}
                  {activeTab === 'slack' && 'Mock Slack Workspace'}
                </h2>
                {dlqCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                    <AlertTriangle className="h-3 w-3" /> {dlqCount} Event(s) in DLQ
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {activeTab === 'studio' &&
                  'Transform natural-language rules into isolated, visually verified AWS serverless stacks.'}
                {activeTab === 'guardian' &&
                  'Inject auth expiries or schema drift and watch Guardian self-heal with 0% data loss.'}
                {activeTab === 'billing' &&
                  'Real-time AWS cost attribution mapped by CloudFormation TenantID and ConnectorID tags.'}
                {activeTab === 'slack' &&
                  'Live webhook receiver enforcing Bearer auth and serving as the Nova Act visual target.'}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs sm:flex">
                <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                <span className="text-slate-400">Active Token:</span>
                <span className="font-mono font-semibold text-emerald-300">{platformState.active_slack_token}</span>
              </div>
              <button
                onClick={fetchPlatformData}
                title="Refresh Telemetry"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-300"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Page Content Container */}
          <main className="mx-auto max-w-7xl p-6">
            {/* ============================================================== */}
            {/* TAB 1: CONNECTOR STUDIO                                        */}
            {/* ============================================================== */}
            {activeTab === 'studio' && (
              <div className="space-y-6">
                {/* 3-Step Visual Journey Bar */}
                <div className="glass-panel rounded-2xl p-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {[
                      {
                        step: 1,
                        title: 'PII Guardrail & Intent',
                        desc: 'Bedrock Guardrails + Nova Lite',
                        icon: Lock,
                      },
                      {
                        step: 2,
                        title: 'Agentic Build & Visual QA',
                        desc: 'Strands (Nova Pro) + Nova Act',
                        icon: Eye,
                      },
                      {
                        step: 3,
                        title: 'Isolated AWS Provisioning',
                        desc: 'S3 Artifact + CloudFormation',
                        icon: Layers,
                      },
                    ].map((s) => {
                      const Icon = s.icon;
                      const done = studioStage > s.step || (studioStage === 3 && s.step === 3);
                      const current = studioStage === s.step;
                      return (
                        <div
                          key={s.step}
                          className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all ${
                            done
                              ? 'border-emerald-500/30 bg-emerald-500/[0.07]'
                              : current
                              ? 'border-cyan-400/35 bg-cyan-500/[0.07]'
                              : 'border-white/[0.05] bg-white/[0.015]'
                          }`}
                        >
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                              done
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : current
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-white/[0.05] text-slate-500'
                            }`}
                          >
                            {done ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              0{s.step}. {s.title}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">{s.desc}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Split Studio Grid */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  {/* LEFT COLUMN (5 cols): Prompt Composer & Contract */}
                  <div className="space-y-6 xl:col-span-5">
                    <div className="glass-panel rounded-2xl p-6">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-white">
                          <Sparkles className="h-4 w-4 text-cyan-400" />
                          Integration Specification
                        </h3>
                        <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10px] text-slate-400">
                          Zero-Trust Input
                        </span>
                      </div>

                      {/* Quick Presets */}
                      <div className="mb-4">
                        <div className="mb-1.5 text-[11px] font-medium text-slate-400">Quick-Fill Scenarios</div>
                        <div className="flex flex-wrap gap-1.5">
                          {PROMPT_PRESETS.map((p) => (
                            <button
                              key={p.id}
                              onClick={() => applyPreset(p)}
                              className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-200"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Tenant + Connector Inputs */}
                      <div className="mb-4 grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-400">Tenant ID</label>
                          <input
                            value={tenantId}
                            onChange={(e) => setTenantId(e.target.value)}
                            className="w-full rounded-xl border border-white/10 bg-[#050811] px-3 py-2 font-mono text-xs text-white transition focus:border-cyan-400/60 focus:outline-none"
                            placeholder="acme"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-400">Connector ID</label>
                          <input
                            value={connectorId}
                            onChange={(e) => setConnectorId(e.target.value)}
                            className="w-full rounded-xl border border-white/10 bg-[#050811] px-3 py-2 font-mono text-xs text-white transition focus:border-cyan-400/60 focus:outline-none"
                            placeholder="stripe-slack-01"
                          />
                        </div>
                      </div>

                      {/* Prompt Input */}
                      <div className="mb-5">
                        <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-400">
                          <span>Plain-English Integration Rule</span>
                          <span className="font-mono text-[10px] text-amber-400/90">Auto-redacts PII &amp; API keys</span>
                        </label>
                        <textarea
                          rows={4}
                          value={prompt}
                          onChange={(e) => setPrompt(e.target.value)}
                          className="w-full rounded-xl border border-white/10 bg-[#050811] p-3.5 text-sm leading-relaxed text-slate-100 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                      </div>

                      {/* Primary Action Buttons */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <button
                          onClick={handleResolveIntent}
                          disabled={!!loadingAction}
                          className="group flex items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-3 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                        >
                          <Lock className="h-4 w-4 text-cyan-300" />
                          <span>{loadingAction === 'resolve' ? 'Sanitizing...' : 'Sanitize & Resolve'}</span>
                        </button>

                        <button
                          onClick={handleBuildAndDeploy}
                          disabled={!!loadingAction}
                          className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 px-4 py-3 text-xs font-semibold text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:opacity-50"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          <span>
                            {loadingAction === 'deploy' ? 'Building Stack...' : 'Build, Verify & Deploy'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Guardrail & Resolved Spec Card */}
                    {resolvedSpec && (
                      <div className="glass-panel rounded-2xl p-6">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                            <ShieldCheck className="h-4 w-4" />
                            Bedrock Guardrail Output
                          </h3>
                          <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                            {resolvedSpec.redactions.length} Masked
                          </span>
                        </div>

                        <div className="mb-4 rounded-xl border border-white/[0.07] bg-[#050811] p-3.5 text-xs leading-relaxed text-slate-200">
                          {renderHighlightedPrompt(resolvedSpec.sanitized_prompt)}
                        </div>

                        <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
                          <span>Deterministic Contract (JSON)</span>
                          <span className="font-mono text-[10px] text-cyan-300">{resolvedSpec.resolver_engine}</span>
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-xl border border-white/[0.06] bg-[#050811] p-3.5 font-mono text-[11px] text-cyan-200">
                          {JSON.stringify(resolvedSpec.intent, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN (7 cols): Live Pipeline Topology + IDE Code Viewer */}
                  <div className="space-y-6 xl:col-span-7">
                    {/* Interactive Architecture Topology Canvas */}
                    <div className="glass-panel rounded-2xl p-6">
                      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-white">
                          <Activity className="h-4 w-4 text-emerald-400" />
                          Isolated Per-Tenant Topology
                        </h3>
                        {activeConnector ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                            {activeConnector.deployment_status}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-500">Awaiting deployment...</span>
                        )}
                      </div>

                      {/* Animated 4-Node Flow */}
                      <div className="rounded-xl border border-white/[0.06] bg-[#050811]/90 p-5">
                        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                          {/* Node 1 */}
                          <div className="w-full rounded-xl border border-indigo-400/30 bg-indigo-500/10 p-3 text-center sm:w-36">
                            <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
                              <Zap className="h-4 w-4" />
                            </div>
                            <div className="text-xs font-bold text-white">
                              {(resolvedSpec?.intent?.source_app || 'Stripe').toUpperCase()}
                            </div>
                            <div className="text-[10px] text-indigo-300/80">HTTPS Webhook</div>
                          </div>

                          <div className="h-6 w-0.5 bg-cyan-400/40 sm:h-0.5 sm:flex-1 sm:pipeline-flow-line" />

                          {/* Node 2 */}
                          <div className="w-full rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-center sm:w-36">
                            <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300">
                              <Layers className="h-4 w-4" />
                            </div>
                            <div className="text-xs font-bold text-white">SQS + DLQ</div>
                            <div className="text-[10px] text-amber-300/80">Zero-Loss Buffer</div>
                          </div>

                          <div className="h-6 w-0.5 bg-cyan-400/40 sm:h-0.5 sm:flex-1 sm:pipeline-flow-line" />

                          {/* Node 3 */}
                          <div className="w-full rounded-xl border border-cyan-400/40 bg-cyan-500/10 p-3 text-center shadow-[0_0_25px_-8px_rgba(34,211,238,0.45)] sm:w-36">
                            <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300">
                              <Server className="h-4 w-4" />
                            </div>
                            <div className="text-xs font-bold text-white">AWS Lambda</div>
                            <div className="text-[10px] text-cyan-300/80">Python 3.12 Stdlib</div>
                          </div>

                          <div className="h-6 w-0.5 bg-cyan-400/40 sm:h-0.5 sm:flex-1 sm:pipeline-flow-line" />

                          {/* Node 4 */}
                          <div className="w-full rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-center sm:w-36">
                            <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                              <MessageSquare className="h-4 w-4" />
                            </div>
                            <div className="text-xs font-bold text-white">Slack API</div>
                            <div className="text-[10px] text-emerald-300/80">
                              {resolvedSpec?.intent?.target_channel || '#ops-alerts'}
                            </div>
                          </div>
                        </div>

                        {/* Sub-dependencies attached to Lambda */}
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 border-t border-white/[0.06] pt-3.5 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 text-rose-200">
                            <KeyRound className="h-3.5 w-3.5 text-rose-400" />
                            AWS Secrets Manager (Runtime Auth)
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-violet-200">
                            <Database className="h-3.5 w-3.5 text-violet-400" />
                            Amazon DynamoDB (Idempotency Lock)
                          </span>
                        </div>
                      </div>

                      {/* Quick Action Bar after Deployment */}
                      {activeConnector && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                          <div className="font-mono text-xs text-slate-300">
                            Stack: <span className="text-cyan-300">{activeConnector.stack_name}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() =>
                                handleSimulateEvent(activeConnector.tenant_id, activeConnector.connector_id, 'normal')
                              }
                              disabled={!!loadingAction}
                              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Fire Test Webhook
                            </button>
                            <button
                              onClick={() => setActiveTab('guardian')}
                              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:text-white"
                            >
                              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                              Open Guardian Ops
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* IDE-Style Output Workbench */}
                    <div className="glass-panel overflow-hidden rounded-2xl">
                      {/* IDE Window Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#070b16] px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                          </div>
                          <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-0.5 text-[11px]">
                            {[
                              { id: 'code', label: 'lambda_function.py', icon: Code2 },
                              { id: 'logs', label: 'Nova Act & Build Logs', icon: Terminal },
                              { id: 'resources', label: 'AWS Stack ARNs', icon: Layers },
                            ].map((t) => {
                              const Icon = t.icon;
                              return (
                                <button
                                  key={t.id}
                                  onClick={() => setCodeTab(t.id)}
                                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                                    codeTab === t.id
                                      ? 'bg-cyan-500/20 text-cyan-200'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <Icon className="h-3 w-3" />
                                  {t.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {codeTab === 'code' && activeCode && (
                          <button
                            onClick={() => handleCopyCode(activeCode)}
                            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
                          >
                            {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            {copiedCode ? 'Copied' : 'Copy Code'}
                          </button>
                        )}
                      </div>

                      {/* IDE Body */}
                      <div className="bg-[#050811] p-4">
                        {!activeCode && !activeLogs.length ? (
                          <div className="flex h-64 flex-col items-center justify-center text-center">
                            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-500">
                              <Terminal className="h-6 w-6" />
                            </div>
                            <p className="text-sm font-medium text-slate-300">Ready to Synthesize Microservice</p>
                            <p className="mt-1 max-w-sm text-xs text-slate-500">
                              Click <strong className="text-cyan-300">Sanitize &amp; Resolve</strong> followed by{' '}
                              <strong className="text-emerald-300">Build, Verify &amp; Deploy</strong> to inspect generated code and Nova Act telemetry.
                            </p>
                          </div>
                        ) : (
                          <>
                            {codeTab === 'code' && (
                              <div className="max-h-[380px] overflow-auto font-mono text-xs leading-relaxed">
                                {activeCode.split('\n').map((line, idx) => (
                                  <div key={idx} className="flex hover:bg-white/[0.03]">
                                    <span className="w-9 shrink-0 select-none pr-3 text-right text-slate-600">
                                      {idx + 1}
                                    </span>
                                    <span className="whitespace-pre text-slate-200">{line}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {codeTab === 'logs' && (
                              <div className="max-h-[380px] space-y-2 overflow-auto font-mono text-xs">
                                {activeLogs.map((line, i) => (
                                  <div
                                    key={i}
                                    className="flex items-start gap-2.5 rounded-lg border border-emerald-500/15 bg-emerald-500/[0.04] px-3 py-2 text-emerald-200"
                                  >
                                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                    <span>{line}</span>
                                  </div>
                                ))}
                                {(activeConnector?.verification || deployedResult?.verification) && (
                                  <div className="mt-3 rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-3.5 text-cyan-100">
                                    <div className="mb-1 flex items-center gap-2 text-xs font-bold text-cyan-300">
                                      <Eye className="h-4 w-4" />
                                      {(activeConnector?.verification || deployedResult?.verification).engine}
                                    </div>
                                    <p className="text-[11px] text-slate-300">
                                      {(activeConnector?.verification || deployedResult?.verification).details}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}

                            {codeTab === 'resources' && activeConnector && (
                              <div className="space-y-2.5 font-mono text-xs">
                                {[
                                  { k: 'CloudFormation Stack', v: activeConnector.stack_name },
                                  { k: 'Webhook Endpoint', v: activeConnector.webhook_url },
                                  { k: 'Lambda Function', v: activeConnector.lambda_name },
                                  { k: 'SQS Main Queue', v: activeConnector.queue_url },
                                  { k: 'SQS Dead-Letter Queue', v: activeConnector.dlq_url },
                                  { k: 'Secrets Manager ARN', v: activeConnector.secret_arn },
                                ].map((item) => (
                                  <div
                                    key={item.k}
                                    className="flex flex-col justify-between gap-1 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 sm:flex-row sm:items-center"
                                  >
                                    <span className="text-slate-400">{item.k}</span>
                                    <span className="truncate text-cyan-300">{item.v}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2: GUARDIAN & SELF-HEALING                                 */}
            {/* ============================================================== */}
            {activeTab === 'guardian' && (
              <div className="space-y-6">
                {/* Executive Health Banner */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-6 py-4 ${
                    dlqCount > 0
                      ? 'border-rose-500/35 bg-gradient-to-r from-rose-950/60 via-amber-950/30 to-transparent'
                      : 'border-emerald-500/30 bg-gradient-to-r from-emerald-950/50 via-cyan-950/20 to-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                        dlqCount > 0
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {dlqCount > 0 ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
                    </div>
                    <div>
                      <div className="font-display text-sm font-bold tracking-wide text-white">
                        {dlqCount > 0
                          ? `INCIDENT ACTIVE — ${dlqCount} EVENT(S) SAFELY BUFFERED IN SQS DLQ`
                          : 'ALL TENANT STACKS NOMINAL — ZERO DROPPED EVENTS'}
                      </div>
                      <p className="text-xs text-slate-400">
                        Guardian continuously guards Secrets Manager credentials and Lambda payload schemas.
                      </p>
                    </div>
                  </div>
                  <div className="font-mono text-xs text-slate-300">
                    Total Heals Executed:{' '}
                    <span className="font-bold text-emerald-300">{platformState.incident_logs.length}</span>
                  </div>
                </div>

                {platformState.connectors.length === 0 ? (
                  <div className="glass-panel flex flex-col items-center justify-center rounded-2xl p-14 text-center">
                    <ShieldCheck className="mb-3 h-10 w-10 text-slate-600" />
                    <h3 className="font-display text-base font-bold text-white">No Deployed Stacks Yet</h3>
                    <p className="mt-1 max-w-md text-xs text-slate-400">
                      Deploy your first isolated tenant connector in Connector Studio to run fault-injection tests and
                      autonomous Bedrock remediation.
                    </p>
                    <button
                      onClick={() => setActiveTab('studio')}
                      className="mt-4 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                    >
                      Go to Connector Studio
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Connector Chaos & Remediation Cards */}
                    <div className="space-y-4">
                      {platformState.connectors.map((c) => {
                        const connectorDlq = platformState.dlq_messages.filter(
                          (m) => m.tenant_id === c.tenant_id && m.connector_id === c.connector_id
                        );
                        const hasAuthErr = connectorDlq.some((m) => m.error_type === 'AUTH_401');
                        const hasDriftErr = connectorDlq.some((m) => m.error_type === 'SCHEMA_DRIFT');

                        return (
                          <div key={c.key} className="glass-panel rounded-2xl p-6">
                            <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-display text-base font-bold text-white">{c.stack_name}</h3>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                      c.status === 'HEALTHY'
                                        ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                                        : 'border border-rose-400/40 bg-rose-500/20 text-rose-300 animate-pulse'
                                    }`}
                                  >
                                    {c.status}
                                  </span>
                                  {c.schema_patched && (
                                    <span className="rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-300">
                                      Bedrock Hot-Patched
                                    </span>
                                  )}
                                </div>
                                <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-400">
                                  <span>
                                    Processed: <strong className="font-mono text-white">{c.events_processed}</strong>
                                  </span>
                                  <span>
                                    SQS DLQ:{' '}
                                    <strong className={`font-mono ${connectorDlq.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                                      {connectorDlq.length}
                                    </strong>
                                  </span>
                                  <span>
                                    Secret Vault:{' '}
                                    <strong className="font-mono text-cyan-300">{c.stored_token}</strong>
                                  </span>
                                </div>
                              </div>

                              {/* Fault Injection Deck */}
                              <div className="flex flex-wrap gap-2">
                                <button
                                  onClick={() => handleSimulateEvent(c.tenant_id, c.connector_id, 'normal')}
                                  disabled={!!loadingAction}
                                  className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/10"
                                >
                                  <Send className="h-3.5 w-3.5 text-emerald-400" />
                                  Normal Event
                                </button>
                                <button
                                  onClick={() => handleSimulateEvent(c.tenant_id, c.connector_id, 'duplicate')}
                                  disabled={!!loadingAction}
                                  className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-cyan-500/10"
                                >
                                  <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                  Duplicate Test
                                </button>
                                <button
                                  onClick={() => handleSimulateEvent(c.tenant_id, c.connector_id, 'auth_401')}
                                  disabled={!!loadingAction}
                                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
                                >
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Inject 401 Expiry
                                </button>
                                <button
                                  onClick={() => handleSimulateEvent(c.tenant_id, c.connector_id, 'schema_drift')}
                                  disabled={!!loadingAction}
                                  className="flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                                >
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Inject Schema Drift
                                </button>
                              </div>
                            </div>

                            {/* Remediation Action Row */}
                            <div className="grid grid-cols-1 gap-3 border-t border-white/[0.07] pt-4 md:grid-cols-2">
                              <button
                                onClick={() => handleGuardianHeal(c.tenant_id, c.connector_id, 'auth')}
                                disabled={!!loadingAction}
                                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                                  hasAuthErr
                                    ? 'border-amber-400 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/25'
                                    : 'border-white/10 bg-white/[0.03] text-slate-200 hover:border-amber-400/40 hover:bg-amber-500/10'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <KeyRound className="h-5 w-5 shrink-0" />
                                  <div>
                                    <div className="text-xs font-bold">Rotate Secret &amp; Redrive SQS DLQ</div>
                                    <div className={`text-[10px] ${hasAuthErr ? 'text-slate-900/80' : 'text-slate-400'}`}>
                                      Fixes HTTP 401 via AWS Secrets Manager
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono text-[10px] font-bold uppercase">
                                  {hasAuthErr ? 'Heal Now' : 'Run'}
                                </span>
                              </button>

                              <button
                                onClick={() => handleGuardianHeal(c.tenant_id, c.connector_id, 'schema')}
                                disabled={!!loadingAction}
                                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                                  hasDriftErr
                                    ? 'border-emerald-300 bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-lg shadow-emerald-500/25'
                                    : 'border-white/10 bg-white/[0.03] text-slate-200 hover:border-emerald-400/40 hover:bg-emerald-500/10'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <Wrench className="h-5 w-5 shrink-0" />
                                  <div>
                                    <div className="text-xs font-bold">Bedrock Hot-Patch &amp; Redrive DLQ</div>
                                    <div className={`text-[10px] ${hasDriftErr ? 'text-slate-900/80' : 'text-slate-400'}`}>
                                      Rewrites Lambda via Nova Pro on KeyError
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono text-[10px] font-bold uppercase">
                                  {hasDriftErr ? 'Patch Now' : 'Run'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* DLQ Inspector + Guardian Diff Timeline */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <div className="glass-panel rounded-2xl p-6">
                        <div className="mb-4 flex items-center justify-between">
                          <h3 className="font-display text-sm font-bold text-amber-300">
                            SQS Dead-Letter Queue Inspector
                          </h3>
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                            {platformState.dlq_messages.length} Trapped
                          </span>
                        </div>
                        {platformState.dlq_messages.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/10 bg-[#050811]/60 p-8 text-center text-xs text-slate-500">
                            Dead-Letter Queue is clean. Trigger an Auth 401 or Schema Drift event to inspect trapped payloads.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {platformState.dlq_messages.map((m) => (
                              <div
                                key={m.dlq_id}
                                className="rounded-xl border border-rose-500/30 bg-[#050811] p-4 text-xs"
                              >
                                <div className="mb-1.5 flex items-center justify-between">
                                  <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                                    {m.error_type}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500">
                                    {m.tenant_id}/{m.connector_id}
                                  </span>
                                </div>
                                <p className="mb-2.5 font-mono text-[11px] text-rose-200">{m.error_msg}</p>
                                <pre className="max-h-40 overflow-auto rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 font-mono text-[11px] text-amber-200">
                                  {JSON.stringify(m.payload, null, 2)}
                                </pre>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="glass-panel rounded-2xl p-6">
                        <div className="mb-4 flex items-center justify-between">
                          <h3 className="font-display text-sm font-bold text-emerald-300">
                            Autonomous Remediation Audit Trail
                          </h3>
                          <span className="font-mono text-[11px] text-slate-400">
                            {platformState.incident_logs.length} Record(s)
                          </span>
                        </div>
                        {platformState.incident_logs.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/10 bg-[#050811]/60 p-8 text-center text-xs text-slate-500">
                            No remediation actions yet. Run either Guardian healing button to see step logs and live code diffs.
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {platformState.incident_logs.map((inc) => (
                              <div
                                key={inc.id}
                                className="rounded-xl border border-emerald-500/25 bg-[#050811] p-4 text-xs"
                              >
                                <div className="mb-2.5 flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-emerald-300">
                                    <CheckCircle2 className="h-4 w-4" />
                                    {inc.action}
                                  </span>
                                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                                    Replayed {inc.replayed_count} msg(s)
                                  </span>
                                </div>
                                <div className="space-y-1.5 border-l-2 border-emerald-500/30 pl-3 font-mono text-[11px] text-slate-300">
                                  {inc.steps.map((s, idx) => (
                                    <div key={idx}>{s}</div>
                                  ))}
                                </div>
                                {inc.code_diff && (
                                  <div className="mt-3 overflow-auto rounded-lg border border-white/10 bg-black/60 font-mono text-[11px]">
                                    <div className="bg-rose-500/15 px-3 py-1.5 text-rose-300">
                                      - {inc.code_diff.before}
                                    </div>
                                    <div className="bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
                                      + {inc.code_diff.after}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 3: FINOPS & BILLING                                        */}
            {/* ============================================================== */}
            {activeTab === 'billing' && (
              <div className="space-y-6">
                {/* 4 KPI Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    {
                      label: 'Active Tenants',
                      value: usageData?.summary?.active_tenants ?? 0,
                      sub: 'Isolated CFN stacks',
                      bar: 'from-cyan-400 to-blue-500',
                      valColor: 'text-white',
                    },
                    {
                      label: 'Lambda Executions',
                      value: usageData?.summary?.total_events ?? 0,
                      sub: '$0.20 / 1M invocations',
                      bar: 'from-sky-400 to-indigo-500',
                      valColor: 'text-sky-300',
                    },
                    {
                      label: 'Bedrock Agent Calls',
                      value: usageData?.summary?.total_bedrock_calls ?? 0,
                      sub: 'Nova Lite + Nova Pro',
                      bar: 'from-violet-400 to-fuchsia-500',
                      valColor: 'text-violet-300',
                    },
                    {
                      label: 'Total Metered AWS Spend',
                      value: `$${totalCost.toFixed(6)}`,
                      sub: 'DynamoDB: msp-usage-ledger',
                      bar: 'from-emerald-400 to-teal-500',
                      valColor: 'text-emerald-300',
                    },
                  ].map((kpi) => (
                    <div key={kpi.label} className="glass-panel relative overflow-hidden rounded-2xl p-5">
                      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${kpi.bar}`} />
                      <div className="text-xs font-medium text-slate-400">{kpi.label}</div>
                      <div className={`mt-2 font-display text-2xl font-bold ${kpi.valColor}`}>{kpi.value}</div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">{kpi.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Visual Spend Breakdown Bar */}
                <div className="glass-panel rounded-2xl p-6">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">AWS Service Cost Mix</h3>
                    <span className="font-mono text-xs text-slate-400">Real-time unit economics</span>
                  </div>
                  <div className="mb-4 flex h-3 w-full overflow-hidden rounded-full bg-white/[0.05]">
                    {finopsBreakdown.map((seg) => (
                      <div
                        key={seg.label}
                        style={{ width: `${Math.max(seg.pct, seg.value > 0 ? 3 : 0)}%` }}
                        className={`${seg.color} transition-all duration-500`}
                        title={`${seg.label}: $${seg.value.toFixed(6)}`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {finopsBreakdown.map((seg) => (
                      <div key={seg.label} className="rounded-xl border border-white/[0.06] bg-[#050811] p-3">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span className={`h-2 w-2 rounded-full ${seg.color}`} />
                          <span className="truncate">{seg.label}</span>
                        </div>
                        <div className="mt-1 font-mono text-xs font-bold text-white">${seg.value.toFixed(6)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tenant Cost Attribution Table + Recent Ledger */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <div className="glass-panel rounded-2xl p-6 xl:col-span-8">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-white">Per-Tenant Chargeback Ledger</h3>
                      <span className="font-mono text-[11px] text-slate-500">Tagged by TenantID</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            <th className="py-2.5 pr-4">Tenant</th>
                            <th className="py-2.5 pr-4">Connector</th>
                            <th className="py-2.5 pr-3">API GW</th>
                            <th className="py-2.5 pr-3">Lambda</th>
                            <th className="py-2.5 pr-3">SQS</th>
                            <th className="py-2.5 pr-3">Bedrock</th>
                            <th className="py-2.5 text-right">Est. USD</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(usageData?.by_connector || []).length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-slate-500">
                                No metered events recorded yet. Run Connector Studio to generate FinOps telemetry.
                              </td>
                            </tr>
                          ) : (
                            usageData.by_connector.map((row) => (
                              <tr
                                key={`${row.tenant_id}/${row.connector_id}`}
                                className="border-b border-white/[0.05] transition hover:bg-white/[0.02]"
                              >
                                <td className="py-3 pr-4 font-semibold text-white">{row.tenant_id}</td>
                                <td className="py-3 pr-4 font-mono text-cyan-300">{row.connector_id}</td>
                                <td className="py-3 pr-3 font-mono">{row.api_calls}</td>
                                <td className="py-3 pr-3 font-mono">{row.lambda_invocations}</td>
                                <td className="py-3 pr-3 font-mono">{row.sqs_messages}</td>
                                <td className="py-3 pr-3 font-mono">{row.bedrock_calls}</td>
                                <td className="py-3 text-right font-mono font-bold text-emerald-400">
                                  ${row.total_cost_usd.toFixed(6)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Recent Metering Feed */}
                  <div className="glass-panel rounded-2xl p-6 xl:col-span-4">
                    <h3 className="mb-4 font-display text-sm font-bold text-white">Recent Ledger Stream</h3>
                    {(usageData?.recent_ledger || []).length === 0 ? (
                      <p className="text-xs text-slate-500">Waiting for metered operations...</p>
                    ) : (
                      <div className="max-h-72 space-y-2.5 overflow-auto pr-1">
                        {usageData.recent_ledger.map((ev) => (
                          <div
                            key={ev.record_id}
                            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#050811] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-[11px] font-semibold text-slate-200">
                                {ev.action}
                              </div>
                              <div className="truncate text-[10px] text-slate-500">
                                {ev.tenant_id}/{ev.connector_id}
                              </div>
                            </div>
                            <span className="ml-2 shrink-0 font-mono text-[11px] font-semibold text-emerald-400">
                              +${ev.cost_usd.toFixed(6)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 4: MOCK SLACK WORKSPACE                                    */}
            {/* ============================================================== */}
            {activeTab === 'slack' && (
              <div className="glass-panel overflow-hidden rounded-2xl">
                <div className="grid min-h-[540px] grid-cols-1 md:grid-cols-12">
                  {/* Authentic Slack Channel Sidebar */}
                  <div className="border-b border-white/[0.07] bg-[#0a0f1e] p-4 md:col-span-3 md:border-b-0 md:border-r">
                    <div className="mb-4 flex items-center justify-between border-b border-white/[0.07] pb-3">
                      <div>
                        <div className="font-display text-sm font-bold text-white">Client Workspace</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" />
                          /mock-saas/slack
                        </div>
                      </div>
                    </div>

                    <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Channels
                    </div>
                    <div className="space-y-1">
                      <button
                        onClick={() => setSelectedSlackChannel('ALL')}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          selectedSlackChannel === 'ALL'
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Layers className="h-3.5 w-3.5" /> All Channels
                        </span>
                        <span className="font-mono text-[10px]">{platformState.slack_inbox.length}</span>
                      </button>
                      {slackChannels.map((ch) => {
                        const count = platformState.slack_inbox.filter((m) => m.channel === ch).length;
                        return (
                          <button
                            key={ch}
                            onClick={() => setSelectedSlackChannel(ch)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                              selectedSlackChannel === ch
                                ? 'bg-cyan-500/20 text-cyan-200'
                                : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Hash className="h-3.5 w-3.5 text-slate-500" />
                              {ch.replace(/^#/, '')}
                            </span>
                            {count > 0 && (
                              <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-6 rounded-xl border border-white/[0.07] bg-[#050811] p-3 text-[11px]">
                      <div className="text-slate-400">Expected Bearer Auth</div>
                      <div className="mt-1 font-mono font-semibold text-emerald-300">
                        {platformState.active_slack_token}
                      </div>
                    </div>
                  </div>

                  {/* Slack Message Feed */}
                  <div className="flex flex-col bg-[#060913] md:col-span-9">
                    <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <Hash className="h-4 w-4 text-slate-400" />
                        <span className="font-display text-sm font-bold text-white">
                          {selectedSlackChannel === 'ALL'
                            ? 'all-alert-channels'
                            : selectedSlackChannel.replace(/^#/, '')}
                        </span>
                        <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] text-slate-400">
                          Nova Act Verification Surface
                        </span>
                      </div>
                      <button
                        onClick={handleClearSlack}
                        className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 transition hover:border-rose-400/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear Feed
                      </button>
                    </div>

                    <div className="flex-1 space-y-3 overflow-auto p-5">
                      {visibleSlackMessages.length === 0 ? (
                        <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center">
                          <MessageSquare className="mb-3 h-10 w-10 text-slate-700" />
                          <p className="text-sm font-medium text-slate-300">No alerts posted yet</p>
                          <p className="mt-1 max-w-sm text-xs text-slate-500">
                            Deploy a connector and click <strong>Fire Test Webhook</strong> to see live authenticated
                            alerts land here in real time.
                          </p>
                        </div>
                      ) : (
                        visibleSlackMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className="flex gap-3.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 transition hover:bg-white/[0.04]"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 text-xs font-bold text-white">
                              AM
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-bold text-white">AegisMSP Connector</span>
                                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-300">
                                  APP
                                </span>
                                <span className="font-mono text-[11px] text-sky-400">{msg.channel}</span>
                                <span className="flex items-center gap-1 text-[11px] text-slate-500">
                                  <Clock className="h-3 w-3" />
                                  {new Date(msg.timestamp).toLocaleTimeString()}
                                </span>
                              </div>
                              <div className="rounded-lg border-l-4 border-rose-500 bg-[#0a1020] px-3.5 py-2.5 text-sm text-slate-100">
                                {msg.text}
                              </div>
                              <div className="mt-2 flex items-center gap-3 font-mono text-[10px] text-slate-500">
                                <span>event_id: {msg.event_id}</span>
                                <span className="uppercase text-rose-400">severity: {msg.severity}</span>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* FLOATING TOAST STACK */}
      <div className="fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-xl ${
              t.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                : t.type === 'info'
                ? 'border-cyan-400/40 bg-slate-900/95 text-cyan-100'
                : 'border-emerald-400/40 bg-emerald-950/90 text-emerald-100'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-bold">{t.title}</div>
              <div className="mt-0.5 text-[11px] opacity-85">{t.detail}</div>
            </div>
            <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
