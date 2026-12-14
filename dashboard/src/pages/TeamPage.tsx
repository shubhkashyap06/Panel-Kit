import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useSiteContext } from '@/components/SiteLayout';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { FormField, Input, Select } from '@/components/ui/input';
import { Badge, CopyButton, ErrorState, LoadingRows, PageHeader } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk, useMembers } from '@/lib/queries';
import type { Member, Role } from '@/lib/types';
import { timeAgo } from '@/lib/utils';

const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including the content model, team and settings.',
  editor: 'Create, edit and publish content and media.',
};

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { siteId } = useSiteContext();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');

  const invite = useMutation({
    mutationFn: () => api.post<{ data: Member; setupLink?: string }>(`/sites/${siteId}/members`, { email, role }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: qk.members(siteId) });
      if (res.setupLink) setLink(res.setupLink);
      else {
        toast.success(`${res.data.email} can now sign in`, { description: 'They already had an account.' });
        close(false);
      }
    },
    onError: (e) => setError(errorMessage(e)),
  });

  function close(o: boolean) {
    if (!o) { setEmail(''); setRole('editor'); setLink(null); setError(''); }
    onOpenChange(o);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    invite.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      {link ? (
        <DialogContent
          title="Send them this link"
          description={`${email} has been added. They’ll use this one-time link to choose a password.`}
          footer={<Button variant="primary" onClick={() => close(false)}>Done</Button>}
        >
          <div className="flex items-center gap-2 rounded-lg bg-sunken p-2 pl-3">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2">{link}</span>
            <CopyButton text={link} />
          </div>
          <p className="mt-3 text-xs text-ink-3">The link expires after about an hour. If it does, they can use “Forgot password” on the sign-in page.</p>
        </DialogContent>
      ) : (
        <DialogContent
          title="Invite someone"
          description="They’ll get access to this website only."
          footer={
            <>
              <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
              <Button variant="primary" type="submit" form="invite" loading={invite.isPending} disabled={!email.includes('@')}>Invite</Button>
            </>
          }
        >
          <form id="invite" onSubmit={submit} className="space-y-4">
            <FormField label="Email" error={error}>
              {(id) => <Input id={id} type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.edu" />}
            </FormField>
            <FormField label="Role" help={ROLE_HELP[role]}>
              {(id) => (
                <Select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  <option value="editor">Editor</option>
                  <option value="owner">Owner</option>
                </Select>
              )}
            </FormField>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

export function TeamPage() {
  const { siteId, site, isOwner } = useSiteContext();
  const { user } = useAuth();
  const members = useMembers(siteId);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  const changeRole = useMutation({
    mutationFn: ({ uid, role }: { uid: string; role: Role }) => api.patch(`/sites/${siteId}/members/${uid}`, { role }),
    onSuccess: () => { toast.success('Role updated'); void qc.invalidateQueries({ queryKey: qk.members(siteId) }); },
    onError: (e) => { toast.error(errorMessage(e)); void qc.invalidateQueries({ queryKey: qk.members(siteId) }); },
  });
  const remove = useMutation({
    mutationFn: (m: Member) => api.del(`/sites/${siteId}/members/${m.uid}`),
    onSuccess: (_d, m) => {
      setRemoving(null);
      if (m.uid === user?.uid) {
        toast.success(`You left ${site.name}`);
        void qc.invalidateQueries({ queryKey: qk.sites });
        navigate('/', { replace: true });
        return;
      }
      toast.success(`${m.email} removed`);
      void qc.invalidateQueries({ queryKey: qk.members(siteId) });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Team"
        description="Everyone who can sign in and edit this website. Each change is recorded under their name."
        actions={isOwner && <Button variant="primary" onClick={() => setInviteOpen(true)}><UserPlus /> Invite</Button>}
      />

      {members.isLoading ? <LoadingRows rows={3} /> : members.isError ? (
        <ErrorState message={errorMessage(members.error)} onRetry={() => void members.refetch()} />
      ) : (
        <ul className="card divide-y divide-line/[0.06]">
          {members.data?.map((m) => {
            const me = m.uid === user?.uid;
            return (
              <li key={m.uid} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-2xs font-semibold text-ink-2">
                  {m.email.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 truncate text-sm font-medium">{m.email}{me && <Badge>You</Badge>}</span>
                  <span className="block text-xs text-ink-3">Added {timeAgo(m.addedAt)}</span>
                </span>
                {isOwner ? (
                  <div className="w-32">
                    <Select
                      value={m.role}
                      aria-label={`Role for ${m.email}`}
                      onChange={(e) => changeRole.mutate({ uid: m.uid, role: e.target.value as Role })}
                    >
                      <option value="editor">Editor</option>
                      <option value="owner">Owner</option>
                    </Select>
                  </div>
                ) : (
                  <Badge className="capitalize">{m.role}</Badge>
                )}
                {(isOwner || me) && (
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(m)}>{me ? 'Leave' : 'Remove'}</Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {(['owner', 'editor'] as const).map((r) => (
          <div key={r} className="rounded-lg border border-dashed border-line/15 px-4 py-3">
            <div className="text-sm font-medium capitalize">{r}</div>
            <div className="mt-0.5 text-xs text-ink-2">{ROLE_HELP[r]}</div>
          </div>
        ))}
      </div>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        danger
        title={removing?.uid === user?.uid ? `Leave ${site.name}?` : `Remove ${removing?.email}?`}
        description={removing?.uid === user?.uid ? 'You’ll lose access until someone invites you again.' : 'They’ll lose access to this website immediately.'}
        confirmLabel={removing?.uid === user?.uid ? 'Leave' : 'Remove'}
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </div>
  );
}
