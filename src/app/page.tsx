import {
  countUnclaimedAttempts,
  countUsers,
  getCurrentUser,
  isGoogleAuthConfigured,
} from "@/lib/auth";
import { readStore } from "@/lib/store";
import { AuthScreen } from "@/components/AuthScreen";
import { TrackerApp } from "@/components/TrackerApp";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    const sp = await searchParams;
    return (
      <AuthScreen
        hasUsers={(await countUsers()) > 0}
        unclaimedAttempts={await countUnclaimedAttempts()}
        googleEnabled={isGoogleAuthConfigured()}
        initialAuthError={sp.auth_error ?? null}
      />
    );
  }

  const data = await readStore(user.id);
  return <TrackerApp initialData={data} user={user} />;
}
