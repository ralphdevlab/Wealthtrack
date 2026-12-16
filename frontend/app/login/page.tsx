"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchResilient } from "../lib/fetchResilient";
import { SpinnerIcon } from "../components/Icons";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const inputClass =
  "mt-1 w-full rounded-lg border border-gray-300 bg-surface px-3 py-2.5 text-base sm:text-sm " +
  "transition-[border-color,box-shadow] duration-150 " +
  "focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/20";

const labelClass = "text-xs font-medium text-gray-600";

export default function LoginPage() {
  const router = useRouter();
  const [isSignup, setIsSignup] = useState(false);

  // Form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }
    if (isSignup && (!firstName || !lastName)) {
      setError("Please enter your first and last name.");
      return;
    }

    setLoading(true);

    const endpoint = isSignup ? "register" : "login";
    const body = isSignup ? { email, password, firstName, lastName } : { email, password };

    try {
      const res = await fetchResilient(
        `${API}/api/auth/${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        {
          onStatusChange: (status) => {
            setWakingUp(status === "waking");
          },
        }
      );

      if (!res.ok) {
        const text = await res.text();
        setError(text || (isSignup ? "Could not create your account." : "Invalid email or password."));
        setLoading(false);
        return;
      }

      const data = await res.json();

      // Store the JWT token and user info
      localStorage.setItem("token", data.token);
      localStorage.setItem("firstName", data.firstName);

      router.push("/");
    } catch {
      setWakingUp(false);
      setError("Couldn't reach the server. Please try again in a moment.");
    }
    setLoading(false);
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 shadow-sm">
        <div className="mb-6">
          <div className="mb-1 text-xl font-semibold text-brand-700">WealthTrack</div>
          <h1 className="text-sm text-gray-600">{isSignup ? "Create your account" : "Welcome back"}</h1>
        </div>

        {/* A real <form> so Enter submits and password managers recognize the fields */}
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {isSignup && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="first-name" className={labelClass}>First name</label>
                <input
                  id="first-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  autoComplete="given-name"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="last-name" className={labelClass}>Last name</label>
                <input
                  id="last-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  autoComplete="family-name"
                  className={inputClass}
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="email" className={labelClass}>Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              inputMode="email"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="password" className={labelClass}>Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isSignup ? "new-password" : "current-password"}
              className={inputClass}
            />
          </div>

          {wakingUp && (
            <div role="status" className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm text-brand-700">
              <SpinnerIcon className="flex-shrink-0" />
              Waking up the server. This can take up to a minute.
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-loss">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            {loading && <SpinnerIcon />}
            {loading ? "Please wait…" : isSignup ? "Create account" : "Log in"}
          </button>
        </form>

        <div className="mt-5 text-center text-sm text-gray-600">
          {isSignup ? "Already have an account?" : "Don't have an account?"}
          <button
            type="button"
            onClick={() => { setIsSignup(!isSignup); setError(""); }}
            className="ml-1 rounded font-medium text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            {isSignup ? "Log in" : "Sign up"}
          </button>
        </div>
      </div>
    </main>
  );
}
