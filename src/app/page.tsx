export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="max-w-xl space-y-6">
        <h1 className="text-4xl font-semibold tracking-tight">Handed</h1>
        <p className="text-lg">
          Send a pay link. Your client pays from a browser wallet, no account needed. The money lands over
          the Fiber Network in seconds and is held safely until the work is approved, or released
          automatically when the review window ends.
        </p>
        <p className="text-sm opacity-70">Testnet build for the Fiber Network &ldquo;Show Me the Use Case&rdquo; hackathon. Work in progress.</p>
      </div>
    </main>
  );
}
