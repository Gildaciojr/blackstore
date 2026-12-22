import { Suspense } from "react";
import LoginPage from "./LoginPage";

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense>
      <LoginPage />
    </Suspense>
  );
}