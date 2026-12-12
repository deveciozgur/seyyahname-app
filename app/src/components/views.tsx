'use client';

// Page bodies: each page of app/(coach) renders one of these; they take the profile and actions from
// the shared shell.
// Each page body is its own chunk (next/dynamic), so a page loads only its own view and not, for example, the task
// bank on the Vault page. They still render on the server, so the first paint has no placeholder.
import dynamic from 'next/dynamic';
import { useCoach } from '@/components/CoachShell';
import CoachChat from '@/components/CoachChat';

const Studio = dynamic(() => import('@/components/Studio'));
const Roadmap = dynamic(() => import('@/components/Roadmap'));
const Vault = dynamic(() => import('@/components/Vault'));
const SessionsView = dynamic(() => import('@/components/SessionsView'));
const Learners = dynamic(() => import('@/components/Learners'));

export function StudioView() {
  const { profile, onActivitySaved, refreshKey } = useCoach();
  return <Studio profile={profile} onActivitySaved={onActivitySaved} refreshKey={refreshKey} />;
}

export function RoadmapView() {
  const { profile, onActivitySaved, refreshKey, rehearse, roadmapKey } = useCoach();
  return <Roadmap key={roadmapKey} profile={profile} onActivitySaved={onActivitySaved} onRehearse={rehearse} refreshKey={refreshKey} />;
}

export function VaultView() {
  const { profile, onActivitySaved, refreshKey } = useCoach();
  return <Vault refreshKey={refreshKey} profile={profile} onReviewed={onActivitySaved} />;
}

export function ArchiveView() {
  const { refreshKey, account } = useCoach();
  return (
    <div className="space-y-10">
      <SessionsView refreshKey={refreshKey} />
      {account.owner && <Learners />}
      {account.name && <p className="text-[13px] text-ink-3">Signed in as {account.name}.</p>}
    </div>
  );
}

/** The chat as a page on smaller screens (wide screens show it in the right column instead). */
export function CoachView() {
  const { llm, wide, onActivitySaved } = useCoach();
  return wide ? null : <CoachChat llm={llm} onSaved={onActivitySaved} />;
}
