import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "@/components/auth/LoginForm";

async function LoginGate() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }
  return <LoginForm />;
}

/**
 * @description Halaman login aplikasi dengan boundary Suspense kompatibel Next.js 16 Cache Components
 * @returns {JSX.Element} Halaman autentikasi
 */
export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <Suspense fallback={<LoginForm />}>
        <LoginGate />
      </Suspense>
    </div>
  );
}
