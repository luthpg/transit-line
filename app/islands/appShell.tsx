import { useEffect, useState } from 'hono/jsx';
import InviteAccept from '@/islands/inviteAccept';
import { initLiff } from '@/islands/liff';
import LocationClient from '@/islands/location';
import UserSettings from '@/islands/userSettings';
import { getInviteTokenFromUrl } from '@/lib/invite';

interface Props {
  liffId: string;
  mock?: boolean;
  initialInviteToken?: string | null;
}

export default function AppShell({
  liffId,
  mock = false,
  initialInviteToken = null,
}: Props) {
  const [inviteToken, setInviteToken] = useState<string | null>(
    initialInviteToken,
  );

  useEffect(() => {
    const syncTokenFromLocation = () => {
      const token = getInviteTokenFromUrl(window.location.search);
      if (token) {
        setInviteToken(token);
      }
    };

    syncTokenFromLocation();

    initLiff(liffId, mock)
      .then(() => {
        syncTokenFromLocation();
      })
      .catch((e) => {
        console.error('LIFF init failed:', e);
      });
  }, []);

  const handleExitInvite = () => {
    window.history.replaceState({}, '', '/app');
    setInviteToken(null);
  };

  if (inviteToken) {
    return (
      <InviteAccept
        liffId={liffId}
        token={inviteToken}
        mock={mock}
        onExitInvite={handleExitInvite}
      />
    );
  }

  return (
    <>
      <UserSettings liffId={liffId} mock={mock} />
      <LocationClient liffId={liffId} mock={mock} />
    </>
  );
}
