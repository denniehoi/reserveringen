import { Suspense } from "react";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<main className="mx-auto max-w-xl px-4 py-8 text-stone-500">Even laden...</main>}>{children}</Suspense>;
}
