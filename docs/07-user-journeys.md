# 7. User Journey Maps

## 7.1 First-time job seeker (activation)
```mermaid
journey
  title Signup to first application (target < 15 minutes)
  section Discover
    Lands on site: 4: Seeker
    Reads how it works: 4: Seeker
  section Sign up
    Continue with Google: 5: Seeker
    Accepts Terms, Privacy, AI processing: 3: Seeker
  section Resume
    Drags in PDF: 5: Seeker
    Sees ATS score 71 and 6 suggestions: 3: Seeker
    ATS version generated (86): 5: Seeker
  section Preferences
    Types "Senior Full Stack" in search bar: 5: Seeker
    Picks AI suggestion, adds Remote, saves search: 4: Seeker
  section Value
    Sees 23 matches above 80%: 5: Seeker
    Turns on Submit automatically (consent): 3: Seeker
    Gets first "Application submitted" email: 5: Seeker
```
**Pain points → design responses**: consent fatigue → one combined, plain-language consent at signup and a separate explicit one for auto-submit; low ATS score anxiety → score framed with concrete fixes; uncertainty about what's sent → every application emailed with link + evidence on the detail page.

## 7.2 Daily loop (retention)
| Stage | Touchpoint | User feeling | Product response |
|---|---|---|---|
| Morning | Daily summary email (08:00 local) | Curious | Stats, top applications, skill gaps |
| Check-in | Dashboard "3 need you" banner | Slight friction | 1-minute finish flow: prepared resume + answers + deep link |
| Action | Finishes a Workday application | Accomplished | "I submitted it" → tracked |
| Update | Interview invite received | Delighted | Manual status → Interview; counts toward success rate |
| Weekly | Weekly summary | Reflective | Trend + "learn Kafka to unlock 14% more matches" |

## 7.3 Needs-you escalation
```mermaid
flowchart LR
  A[Match ≥ threshold] --> B{Employer site type}
  B -->|Greenhouse/Lever/Ashby/SR| C[Selenium fills form]
  C --> D{Blocker?}
  D -->|none| E[Submit → email ✔]
  D -->|CAPTCHA / login / unknown required Q| F[NEEDS_USER + email]
  B -->|Workday / unknown| F
  B -->|LinkedIn, Indeed, Naukri…| G[READY: prepared package + deep link]
  F --> H[User opens detail page → finishes in ~1 min → I submitted it]
  G --> H
  H --> I[Answer saved to profile → next time automated]
```
Each answered question is saved to `Profile.screeningAnswers`, so automation coverage grows with use.

## 7.4 White-label agency recruiter
Agency signs → tenant created (brand, domain, sender) → recruiter invites candidates → candidates upload resumes under agency brand → agency adds employer API keys from client companies → applications to those employers go via `api_submit`, others via browser automation → agency dashboard tracks placements.
