import { Link } from 'react-router-dom'
import { BrandMark, ButtonLink } from '../components/ui'

export function LandingPage() {
  return (
    <div className="relative mx-auto min-h-[100dvh] max-w-5xl overflow-hidden px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
      <header className="animate-rise flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <BrandMark size="sm" />
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="inline-flex min-h-11 items-center rounded-full bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] px-4 py-2 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(255,92,138,0.25)]"
          >
            Sign up
          </Link>
        </div>
      </header>

      <section className="relative mt-10 grid min-h-[72dvh] items-center gap-10 lg:mt-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="relative z-10 max-w-xl">
          <p className="animate-rise-delay-1 mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--orange)]">
            Dating, slowed down
          </p>
          <h1 className="animate-rise display text-[clamp(2.4rem,7vw,4.2rem)] font-semibold leading-[0.95] tracking-tight text-[var(--ink)]">
            <span className="bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] bg-clip-text text-transparent">
              BigVig&apos;s Big Dating App
            </span>
            <span className="mt-3 block whitespace-nowrap text-[clamp(1.05rem,4.2vw,2.35rem)] leading-tight">
              A Match Only Needs To Get Lit Once
            </span>
          </h1>
          <p className="animate-rise-delay-1 mt-5 max-w-md text-lg text-[var(--ink-soft)]">
            The last thing you need to doomscroll on is love, so take it easy. With only one match a
            day, it&apos;s gonna make the wait feel even better when you see sparks fly.
          </p>
          <div className="animate-rise-delay-2 mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <ButtonLink to="/signup" className="min-h-12 w-full min-w-[180px] sm:w-auto">
              Sign up
            </ButtonLink>
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center justify-center px-2 text-sm font-semibold text-[var(--ink-soft)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
            >
              Log in
            </Link>
          </div>
          <p className="animate-rise-delay-2 mt-5 text-sm text-[var(--muted)]">
            Built at UTD. Open to everyone. 18+. Not an official UTD product.
          </p>
        </div>

        <div className="animate-rise-delay-1 relative mx-auto w-full max-w-md">
          <div className="absolute -inset-8 rounded-[3rem] bg-gradient-to-br from-[var(--pink)]/25 via-[var(--orange)]/20 to-transparent blur-2xl" />
          <div className="animate-float relative overflow-hidden rounded-[2.25rem] bg-gradient-to-br from-[#ff8fab] via-[#ff7a45] to-[#ffb07a] p-[1px] shadow-[0_30px_80px_rgba(255,92,138,0.28)]">
            <div className="relative min-h-[420px] overflow-hidden rounded-[2.2rem] bg-[#2a1520]">
              <img
                src="https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?auto=format&fit=crop&w=900&q=80"
                alt="Two people sharing a warm outdoor moment"
                className="absolute inset-0 h-full w-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#2a1520]/85 via-[#2a1520]/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">Today&apos;s idea</p>
                <p className="display mt-2 text-2xl font-semibold leading-tight">One careful yes beats a hundred maybes.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-16 grid gap-6 sm:grid-cols-3">
        {[
          {
            title: 'One match',
            body: 'Instead of getting overwhelmed with who to choose, take your time on choosing the one for you.',
          },
          {
            title: 'Mutual unlock',
            body: 'Private information such as photos, names, and contact info are hidden until both parties are mutually interested.',
          },
          {
            title: 'Create your own sparks',
            body: 'Once you and your match finally start feeling it, turn this little spark into a bonfire for you both to bond over.',
          },
        ].map((item, i) => (
          <div
            key={item.title}
            className="rounded-[1.5rem] bg-white/70 p-5 ring-1 ring-black/[0.04] backdrop-blur-sm"
            style={{ animationDelay: `${0.1 * i}s` }}
          >
            <h2 className="display text-xl font-semibold">{item.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">{item.body}</p>
          </div>
        ))}
      </section>
    </div>
  )
}
