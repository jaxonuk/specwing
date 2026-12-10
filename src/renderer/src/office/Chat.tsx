// Talking to the manager: the full conversation (Chat tab) and the compact dock on the office floor.
import { useEffect, useRef, useState } from 'react';
import type { AgentJob, OfficeMessage, Snapshot } from '../../../shared/api';
import { api, Icon, cleanError, timeOf, Wing } from '../ui';

const IDEAS = [
  'Make a 30-second launch video for our new feature',
  'Design a pricing page with three plans',
  'Write release notes from the last ten commits',
  'Find and fix the bug that crashes checkout',
];

export function Composer(props: { snap: Snapshot; projectId: string | null; setProjectId: (id: string) => void; onError: (m: string) => void; onSent?: () => void; autoFocus?: boolean; compact?: boolean }) {
  const { snap } = props;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  const pending = snap.office.thread.some((m) => m.pending);
  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await api.officeSend({ text: t, projectId: props.projectId });
      setText('');
      props.onSent?.();
    } catch (e) {
      props.onError(cleanError(e));
    } finally {
      setSending(false);
    }
  };
  return (
    <form className={`cmp ${props.compact ? 'compact' : ''}`} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <textarea
        value={text} autoFocus={props.autoFocus} rows={props.compact ? 1 : 2} maxLength={8000}
        placeholder={`Tell ${manager?.name ?? 'your manager'} what you need…`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
        aria-label={`Message ${manager?.name ?? 'the manager'}`}
      />
      <div className="cmp-bar">
        {snap.projects.length > 1 ? (
          <select value={props.projectId ?? ''} onChange={(e) => props.setProjectId(e.target.value)} title="Where the team puts the work">
            {snap.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : <span className="cmp-where">{snap.projects[0] ? <><Icon name="folder" size={12} /> {snap.projects[0].name}</> : 'No workspace folder yet'}</span>}
        <span className="grow" />
        {pending && <span className="cmp-thinking"><span className="dots"><i /><i /><i /></span> {manager?.name} is routing</span>}
        <button className="btn btn-primary btn-sm" type="submit" disabled={!text.trim() || sending}><Icon name="send" size={13} /> Send</button>
      </div>
    </form>
  );
}

function Message({ m, snap, onOpenJob, onAnswer, brief }: { m: OfficeMessage; snap: Snapshot; onOpenJob: (j: AgentJob) => void; onAnswer: (m: OfficeMessage, c: string) => void; brief?: boolean }) {
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  if (m.from === 'owner') {
    return <div className="msg msg-owner"><div className="msg-bubble">{m.text}</div><time>{timeOf(m.at).slice(0, 5)}</time></div>;
  }
  return (
    <div className="msg msg-mgr">
      <span className="msg-av" aria-hidden="true"><Wing size={16} color="#fff" /></span>
      <div className="msg-body">
        <div className="msg-who">{manager?.name ?? 'Manager'} <time>{timeOf(m.at).slice(0, 5)}</time>{m.simulated && !m.pending && <em className="sim"> demo routing</em>}</div>
        {m.pending ? <div className="msg-bubble"><span className="dots"><i /><i /><i /></span></div> : <div className="msg-bubble">{m.text}</div>}
        {brief && m.handoffs.length > 0 && (
          <div className="handoff-line">
            <svg width="13" height="10" viewBox="0 0 22 15" aria-hidden="true"><rect x="0.8" y="0.8" width="20.4" height="13.4" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M1 1.5L11 8.5L21 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
            Handed to {m.handoffs.filter((h) => !h.error).map((h) => h.workerName).join(', ') || 'nobody'}
          </div>
        )}
        {!brief && m.handoffs.length > 0 && (
          <div className="handoffs">
            {m.handoffs.map((h, i) => {
              const j = snap.jobs.find((x) => x.id === h.jobId);
              return (
                <button key={i} className={`handoff ${h.error ? 'bad' : ''}`} disabled={!j} onClick={() => j && onOpenJob(j)} title={h.error ?? 'Open the work'}>
                  <svg width="15" height="11" viewBox="0 0 22 15" aria-hidden="true"><rect x="0.8" y="0.8" width="20.4" height="13.4" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M1 1.5L11 8.5L21 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
                  <strong>{h.workerName}</strong> <span className="ellipsis">{h.error ?? h.title}</span>
                  {j && <span className={`hs hs-${j.status}`}>{j.status === 'running' ? 'working' : j.status}</span>}
                </button>
              );
            })}
          </div>
        )}
        {m.ask && (
          <div className="ask">
            <p>{m.ask.question}</p>
            <div className="need-choices">
              {m.ask.choices.map((c) => (
                <button key={c} className={`btn btn-sm ${m.ask!.answer === c ? 'btn-primary' : ''}`} disabled={!!m.ask!.answer} onClick={() => onAnswer(m, c)}>{c}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatView(props: { snap: Snapshot; projectId: string | null; setProjectId: (id: string) => void; onOpenJob: (j: AgentJob) => void; onError: (m: string) => void }) {
  const { snap } = props;
  const end = useRef<HTMLDivElement>(null);
  const thread = snap.office.thread;
  const manager = snap.workers.find((w) => w.id === snap.office.managerId);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [thread.length, thread.at(-1)?.pending]);
  const answer = (m: OfficeMessage, c: string) => void api.officeAnswer({ messageId: m.id, answer: c }).catch((e) => props.onError(cleanError(e)));
  return (
    <div className="chat">
      <div className="chat-scroll">
        <div className="chat-inner">
          {!thread.length && (
            <div className="chat-intro">
              <span className="msg-av big" aria-hidden="true"><Wing size={26} color="#fff" /></span>
              <h1>Talk to {manager?.name ?? 'your manager'}</h1>
              <p>Say what you need in your own words. {manager?.name ?? 'The manager'} splits it up, hands each piece to the right person and only comes back when something needs your decision.</p>
              <div className="ideas">
                {IDEAS.map((i) => <button key={i} className="idea" onClick={() => void api.officeSend({ text: i, projectId: props.projectId }).catch((e) => props.onError(cleanError(e)))}>{i}</button>)}
              </div>
            </div>
          )}
          {thread.map((m) => <Message key={m.id} m={m} snap={snap} onOpenJob={props.onOpenJob} onAnswer={answer} />)}
          <div ref={end} />
        </div>
      </div>
      <div className="chat-foot">
        <div className="chat-inner">
          <Composer snap={snap} projectId={props.projectId} setProjectId={props.setProjectId} onError={props.onError} autoFocus />
          {thread.length > 0 && <button className="link-btn" onClick={() => void api.officeClear()}>Clear conversation</button>}
        </div>
      </div>
    </div>
  );
}

/** The compact conversation that floats on the studio floor. */
export function OfficeDock(props: { snap: Snapshot; onHire?: () => void; projectId: string | null; setProjectId: (id: string) => void; onOpenChat: () => void; onOpenJob: (j: AgentJob) => void; onError: (m: string) => void }) {
  const { snap } = props;
  const last = snap.office.thread.filter((m) => m.from === 'manager').slice(-1);
  const answer = (m: OfficeMessage, c: string) => void api.officeAnswer({ messageId: m.id, answer: c }).catch((e) => props.onError(cleanError(e)));
  return (
    <div className="ofc-dock">
      {last.length > 0 && (
        <div className="ofc-dock-thread">
          {last.map((m) => <Message key={m.id} m={m} snap={snap} onOpenJob={props.onOpenJob} onAnswer={answer} brief />)}
          <button className="link-btn" onClick={props.onOpenChat}>Whole conversation</button>
        </div>
      )}
      <div className="ofc-dock-row">
        <Composer snap={snap} projectId={props.projectId} setProjectId={props.setProjectId} onError={props.onError} compact />
        {props.onHire && <button className="btn ofc-hire" onClick={props.onHire}><Icon name="plus" size={14} /> Hire</button>}
      </div>
    </div>
  );
}
