import { Suspense } from "react";
import { SetupProvider } from "@/lib/data";
import { AppHeader } from "@/components/AppHeader";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SetupProvider>
      <Suspense>
        <AppHeader />
        <main className="mx-auto w-full max-w-[1600px] px-4 pb-24 pt-4">{children}</main>
      </Suspense>
    </SetupProvider>
  );
}
