import { Suspense } from "react";
import { SetupProvider } from "@/lib/data";
import { AppHeader } from "@/components/AppHeader";
import { LoginGuard } from "@/components/LoginGuard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <LoginGuard>
      <SetupProvider>
        <Suspense>
          <AppHeader />
          <main className="mx-auto w-full max-w-[1600px] px-4 pb-24 pt-4">{children}</main>
        </Suspense>
      </SetupProvider>
    </LoginGuard>
  );
}
