import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, RotateCw, Plus, Check, Copy, AlertCircle, BarChart, Info, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { domainsApi } from '../services/api';

const STATUS = {
  pass: { label: '✓ Verified', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  mismatch: { label: 'Needs updating', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  missing: { label: 'Not found yet', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  unknown: { label: 'Not checked', cls: 'bg-gray-50 text-gray-600 border-gray-200' },
};

const formatDate = (value) => (value ? new Date(value).toLocaleString() : 'never');

function RecordCard({ number, title, subtitle, status, records, valueLabel = 'Value', emptyText, children }) {
  const [copied, setCopied] = useState(null);
  const state = STATUS[status] || STATUS.unknown;

  const copy = async (value, key) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* clipboard blocked: the value is still visible to select */
    }
  };

  return (
    <div className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-2xs space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <span
            className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
              status === 'pass' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {number}
          </span>
          <div>
            <h3 className="font-bold text-sm text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <span className={`text-xs font-bold px-3 py-1 rounded-full border whitespace-nowrap ${state.cls}`}>{state.label}</span>
      </div>

      {records.length === 0 ? (
        <p className="text-xs text-gray-500">{emptyText}</p>
      ) : (
        <div className="space-y-2">
          {records.map((r) => (
            <div
              key={`${r.name}-${r.value}`}
              className="bg-[#fafafa] rounded-2xl p-3 border border-gray-100 text-xs flex items-start justify-between gap-3"
            >
              <dl className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-1 min-w-0">
                <dt className="text-gray-400 font-semibold">Type</dt>
                <dd className="font-mono font-bold text-gray-800">{r.type}</dd>
                <dt className="text-gray-400 font-semibold">Name</dt>
                <dd className="font-mono text-gray-600 break-all">{r.name}</dd>
                <dt className="text-gray-400 font-semibold">{valueLabel}</dt>
                <dd className="font-mono text-gray-700 break-all">{r.value}</dd>
              </dl>
              <button
                type="button"
                onClick={() => copy(r.value, r.value)}
                className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-600 font-bold inline-flex items-center gap-1 shrink-0"
              >
                {copied === r.value ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied === r.value ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export default function Domains() {
  const navigate = useNavigate();
  const { name: routeName } = useParams();
  const { setSettings, notify } = useApp();

  const [domains, setDomains] = useState([]);
  const [warmup, setWarmup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [checking, setChecking] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  // The latest list, so a slow DNS check never overwrites a domain added meanwhile.
  const domainsRef = useRef([]);
  const applyDomains = useCallback(
    (next) => {
      domainsRef.current = next;
      setDomains(next);
      setSettings((prev) => ({ ...prev, domains: next }));
    },
    [setSettings]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await domainsApi.list();
      applyDomains((res?.domains || []).filter((d) => d?.name));
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [applyDomains]);

  useEffect(() => {
    load();
  }, [load]);

  const domain = routeName ? domains.find((d) => d.name === routeName) : domains[0];
  const domainName = domain?.name;

  useEffect(() => {
    if (!domainName) return undefined;
    let active = true;
    domainsApi
      .get(domainName)
      .then((res) => active && setWarmup(res?.warmup || null))
      .catch(() => active && setWarmup(null));
    return () => {
      active = false;
    };
  }, [domainName]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await domainsApi.check(domainName);
      applyDomains(domainsRef.current.map((d) => (d.name === res.domain.name ? res.domain : d)));
      const ok = Object.values(res.domain.records || {}).filter((v) => v === 'pass').length;
      notify({ type: ok === 3 ? 'success' : 'info', message: `DNS checked: ${ok} of 3 records verified.` });
    } catch (err) {
      notify({ type: 'error', title: 'Could not check DNS', message: err.message });
    } finally {
      setChecking(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await domainsApi.add(newName.trim());
      applyDomains([...domainsRef.current, res.domain]);
      setNewName('');
      setShowAdd(false);
      notify({ type: 'success', message: `Domain ${res.domain.name} added.` });
      navigate(`/domains/${encodeURIComponent(res.domain.name)}`);
    } catch (err) {
      notify({ type: 'error', title: 'Could not add domain', message: err.message });
    } finally {
      setAdding(false);
    }
  };

  const records = domain?.records || {};
  const expected = domain?.expected || {};
  const passed = ['spf', 'dkim', 'dmarc'].filter((k) => records[k] === 'pass').length;
  const allPassed = passed === 3;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Back"
            onClick={() => navigate('/settings')}
            className="w-8 h-8 rounded-full bg-white border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-700 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 break-all">{domainName || routeName || 'Sending domain'}</h1>
            {domain && (
              <p className="text-xs text-gray-500 font-medium mt-0.5">Sending domain · last checked {formatDate(domain.lastCheckedAt)}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {domain && (
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-gray-800 border border-gray-200 hover:bg-gray-50 flex items-center gap-1.5 shadow-2xs"
            >
              <RotateCw className={`w-3.5 h-3.5 text-gray-500 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking...' : 'Check again'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-black text-white hover:bg-zinc-800 flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add domain</span>
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="p-4 bg-white border border-gray-200 rounded-3xl flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            aria-label="Domain name"
            placeholder="treeteaceylon.com"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 bg-white border border-gray-200 rounded-xl p-2.5 text-xs font-mono font-bold"
            required
          />
          <button type="submit" disabled={adding} className="px-4 py-2 bg-black text-white disabled:bg-gray-400 text-xs font-bold rounded-xl">
            {adding ? 'Adding...' : 'Save domain'}
          </button>
        </form>
      )}

      {domains.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {domains.map((d) => (
            <button
              key={d.name}
              type="button"
              onClick={() => navigate(`/domains/${encodeURIComponent(d.name)}`)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold font-mono border ${
                d.name === domainName ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}

      {loading && !domain && <p className="text-sm text-gray-500">Loading domains...</p>}
      {loadError && (
        <div className="p-4 rounded-3xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={load} className="font-bold underline">
            Try again
          </button>
        </div>
      )}
      {!loading && !loadError && !domain && (
        <div className="p-8 rounded-3xl bg-white border border-gray-100 text-center text-sm text-gray-600">
          {routeName ? `${routeName} hasn’t been added yet.` : 'No sending domain yet.'} Use Add domain to see its DNS records.
        </div>
      )}

      {domain && (
        <>
          <div
            className={`p-4 rounded-3xl border flex items-start gap-3 ${
              allPassed ? 'bg-emerald-50/60 border-emerald-200' : 'bg-[#fef9c3]/50 border-[#fef08a]'
            }`}
          >
            {allPassed ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-amber-800 shrink-0" />
            )}
            <div>
              <h2 className="font-bold text-sm text-gray-900">{passed} of 3 records verified</h2>
              <p className="text-xs text-gray-600 mt-0.5">
                {allPassed
                  ? 'SPF, DKIM and DMARC are in place.'
                  : 'Add the records marked below where your DNS is managed, then check again. Changes can take up to an hour to show.'}
              </p>
              <p className="text-xs text-gray-600 mt-0.5">
                Amazon SES status: <b>{domain.sesStatus || 'not checked (simulation mode)'}</b>
              </p>
            </div>
          </div>

          <RecordCard
            number={1}
            title="SPF · says Amazon SES may send for you"
            subtitle="TXT record on the root of your domain"
            status={records.spf}
            records={expected.spf ? [records.spf === 'pass' && domain.found?.spf ? { ...expected.spf, value: domain.found.spf } : expected.spf] : []}
            emptyText="Check again to load this record."
          >
            {records.spf === 'mismatch' && (
              <p className="text-xs text-amber-900">
                You already have an SPF record. Edit it to the value above. Don’t add a second one, because two SPF records break both.
              </p>
            )}
          </RecordCard>

          <RecordCard
            number={2}
            title="DKIM · signs every email so it can’t be forged"
            subtitle="3 CNAME records"
            status={records.dkim}
            records={expected.dkim || []}
            valueLabel="Points to"
            emptyText={
              records.dkim === 'pass'
                ? 'Amazon SES reports DKIM as verified.'
                : 'Amazon SES creates these records. Turn simulation mode off, then check again.'
            }
          />

          <RecordCard
            number={3}
            title="DMARC · tells inboxes what to do with fakes"
            subtitle="Required by Gmail and Yahoo for anyone sending 5,000+ a day"
            status={records.dmarc}
            records={expected.dmarc ? [domain.found?.dmarc ? { ...expected.dmarc, value: domain.found.dmarc } : expected.dmarc] : []}
            emptyText="Check again to load this record."
          >
            {records.dmarc !== 'pass' && (
              <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200 flex items-start gap-3">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-900 leading-relaxed">
                  <b>Start with p=none</b> to watch reports without blocking anything. Once reports look clean for a few weeks, move to{' '}
                  <b>p=quarantine</b>.
                </p>
              </div>
            )}
          </RecordCard>

          {warmup?.enabled && (
            <div className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BarChart className="w-5 h-5 text-purple-700 shrink-0" />
                  <div>
                    <h3 className="font-bold text-sm text-gray-900">Warm-up plan</h3>
                    <p className="text-xs text-gray-500 mt-0.5">New domains build trust by growing volume slowly</p>
                  </div>
                </div>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
                  {warmup.finished ? 'Finished' : warmup.day ? `Day ${warmup.day} of ${warmup.schedule.length}` : 'Not started'}
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {(warmup.schedule || []).map((limit, i) => {
                  const today = !warmup.finished && warmup.day === i + 1;
                  return (
                    <div
                      key={limit}
                      className={`p-2.5 rounded-2xl text-center border ${
                        today ? 'bg-black text-white border-black' : 'bg-gray-50 border-gray-100 text-gray-900'
                      }`}
                    >
                      <p className={`text-[11px] font-semibold ${today ? 'text-zinc-300' : 'text-gray-500'}`}>{today ? 'Today' : `Day ${i + 1}`}</p>
                      <p className="text-sm font-extrabold mt-0.5">{limit.toLocaleString()}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
