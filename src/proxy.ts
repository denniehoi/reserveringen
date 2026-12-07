import { NextResponse, type NextRequest } from "next/server";

// De inlog staat in de browser (gedeeld met het kassabeheer); de pagina's controleren dat zelf
// en sturen wie niet is ingelogd naar het beheer. De database laat zonder inlog niets zien.
export function proxy(request: NextRequest) {
  return NextResponse.next({ request });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
