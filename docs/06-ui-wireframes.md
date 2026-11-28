# 6. UI Wireframes & Component Hierarchy

Design principles: extremely simple, one primary action per screen, mobile-first (360 px), WCAG 2.2 AA (skip link, landmarks, visible focus, 44 px targets, `aria-live` for async status, reduced-motion support, color never the only signal). Built with Next.js + Tailwind v4 + shadcn/ui primitives; tenant brand color injected via `--brand-primary`.

## 6.1 Landing
```text
┌──────────────────────────────────────────────┐
│ AutoApply AI                [Sign in] [Get started] │
├──────────────────────────────────────────────┤
│        One resume. The right jobs. Applied.        │
│   Matches you to roles that fit and applies…       │
│      [ Upload your resume ]  [ How it works ]      │
├──────────────────────────────────────────────┤
│ [📄 Upload one resume ] [🔎 Tell us what you want] │
│ [✉ We apply where it fits] [🛡 You stay in control] │
├──────────────────────────────────────────────┤
│ © · Privacy · Terms                                │
└──────────────────────────────────────────────┘
```

## 6.2 Login
```text
┌──────────── card ────────────┐
│ Welcome back                  │
│ [ Continue with Google     ]  │
│ [ Continue with Microsoft  ]  │
│ [ Continue with LinkedIn   ]  │
│ ───────── or ─────────        │
│ Email    [______________]     │
│ Password [______________]     │
│ [ Sign in ]                   │
│ New here? Create an account   │
└───────────────────────────────┘
```

## 6.3 Dashboard
```text
┌ sidebar ┐┌──────────────────────────────────────────┐
│ ▣ Dash  ││ Dashboard                     [Find jobs]│
│ 🔎 Search││ ⚠ 3 applications need a quick review [Review]│
│ 💼 Apps  ││ ┌Total┐┌Today┐┌Success┐┌Interv.┐┌ATS┐┌Match┐│
│ 📄 Resume││ │ 142 ││  9  ││  18%  ││   4   ││ 86││ 84% ││
│ ⚙ Settings│ └─────┘└─────┘└───────┘└───────┘└───┘└─────┘│
│ 💳 Billing││ Recent activity                  View all  │
│          ││ Senior FS Engineer · Foo · 87%   [Applied] │
│          ││ Backend Eng · Bar · 82%       [Needs you]  │
└──────────┘└──────────────────────────────────────────┘
Mobile: widgets 2-col grid; sidebar → bottom tab bar (5 items)
```

## 6.4 Job search (Google-like)
```text
            ┌───────────────────────────────────────┐
            │ 🔎 Software Engineer, Product Manager… [Search] │
            └───────────────────────────────────────┘
 ✨ Senior Software Engineer · Full Stack Developer · Platform Engineer
 Recent: react remote, data scientist bengaluru
 ☐ Remote only   [Filters ▾]   [Save search]
 ┌ Filters: Locations [____] Min salary [____] Mode ☑remote ☑hybrid ☐onsite ┐
 ┌────────────────────────────────────────────────┐
 │ Senior Full Stack Engineer          [87% match]│
 │ Foo · Remote – India · remote                  │
 │ Gaps: kafka                                    │
 └────────────────────────────────────────────────┘
```

## 6.5 Applications
```text
[All] [Needs you] [Applied] [Interview] [Rejected]
┌Job title───────┬Company┬Platform──┬Status────┬Applied──┬Match┬Resume used┐
│Senior FS Eng   │Foo    │greenhouse│Applied   │28 Nov   │87%  │CV (ATS)   │
│Backend Eng     │Bar    │lever     │Needs you │—        │82%  │CV (ATS)   │
└────────────────┴───────┴──────────┴──────────┴─────────┴─────┴───────────┘
(horizontal scroll on mobile; caption + scoped headers for screen readers)
```
Detail page: "Finish this application" card (reason, steps, [Open application page] [I submitted it]) · cover letter · timeline + status select · "Why this matched" breakdown & gaps.

## 6.6 Resume manager
```text
┌───────── drag & drop zone ─────────┐
│  ⬆ Drag your resume here, or choose a file │
│     PDF or DOCX, up to 5 MB              │
└──────────────────────────────────────┘
┌ Versions ───────────────────┐ ┌ ATS check — 86/100 ────────┐
│ CV.pdf  Original  ATS 71 ✔  │ │ ✓ Email and phone present  │
│ CV (ATS) ATS-opt. ATS 86 ✔  │ │ • 40% bullets quantified   │
└─────────────────────────────┘ │ Missing: kafka, python     │
                                │ Suggestions…               │
                                └────────────────────────────┘
```

## 6.7 Settings
Auto-apply rules (threshold slider, daily cap, per-company cap, **Submit automatically** consent checkbox, pause) · Platforms list with handling mode badge and terms note · Your data (Download JSON, type-DELETE erasure).

## 6.8 Billing
Three plan cards (Free / Pro / Agency-White-label) with current plan highlighted → Stripe Checkout.

## 6.9 Component hierarchy
```text
RootLayout (tenant branding, skip link)
├── Landing ─ Header(Nav, Button) · Hero · FeatureCard×4 · Footer
├── Login ─ Card ─ OAuthButtons · Divider · CredentialsForm(Input, Label, ConsentCheckbox)
└── AppLayout (auth guard) ─ Sidebar(NavLink×6, SignOut) · MobileTabBar · <main>
    ├── Dashboard ─ PageHeader · NeedsYouBanner · StatGrid(Stat×6) · RecentActivity(ListItem, Badge)
    ├── Search ─ SearchClient ─ SearchBar · SuggestionChips · RecentSearches · FilterPanel · SaveSearchButton · JobCard×n(Badge)
    ├── Applications ─ StatusFilterTabs · ApplicationsTable(Row, Badge) · Pagination
    │   └── ApplicationDetail ─ FinishCard · CoverLetterCard · Timeline(StatusForm) · MatchBreakdownCard
    ├── Resumes ─ UploadResume(DropZone, live status) · ResumeVersionList · AtsReportCard
    ├── Settings ─ PolicyForm · PlatformList(Badge) · DangerZone(Export, Delete)
    └── Billing ─ PlanCard×3(Checkout form)
UI primitives: Button(variants) · Card · Input · Label · Badge(tones) · Stat · PageHeader
```
