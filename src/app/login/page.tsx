import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </main>
  );
}
