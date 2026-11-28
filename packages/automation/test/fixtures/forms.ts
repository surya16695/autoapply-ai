// Mock employer application pages modelled on real ATS markup patterns.
const page = (title: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;

const GH_FIELDS = `
  <div class="field"><label for="first_name">First Name *</label><input id="first_name" name="first_name" required></div>
  <div class="field"><label for="last_name">Last Name *</label><input id="last_name" name="last_name" required></div>
  <div class="field"><label for="email">Email *</label><input id="email" name="email" type="email" required></div>
  <div class="field"><label for="phone">Phone</label><input id="phone" name="phone" type="tel"></div>
  <div class="field"><label for="resume">Resume/CV *</label><input id="resume" name="resume" type="file" required></div>
  <div class="field"><label for="linkedin">LinkedIn Profile</label><input id="linkedin" name="linkedin"></div>
  <div class="field"><label for="sponsor">Will you now or in the future require visa sponsorship? *</label>
    <select id="sponsor" name="sponsor" required><option value="">Select...</option><option>Yes</option><option>No</option></select></div>
  <fieldset><legend>Are you legally authorized to work in this country? *</legend>
    <label><input type="radio" name="auth" value="yes" required> Yes</label>
    <label><input type="radio" name="auth" value="no"> No</label></fieldset>
  <div class="field"><label for="why">Why do you want to work here? *</label><textarea id="why" name="why" required></textarea></div>
  <div class="field"><label for="gender">Gender</label>
    <select id="gender" name="gender"><option value="">Select...</option><option>Male</option><option>Female</option><option>Non-binary</option><option>Decline to self-identify</option></select></div>
  <div class="field"><label for="twitter">Twitter</label><input id="twitter" name="twitter"></div>`;

const ghForm = (extra = "") =>
  `<h1>Senior Full Stack Engineer</h1><button type="button" id="reveal">Apply</button>
   <form id="application-form" action="/submit/greenhouse" method="post" enctype="multipart/form-data" style="display:none">
   ${GH_FIELDS}${extra}<button type="submit">Submit Application</button></form>
   <script>document.getElementById('reveal').onclick=()=>{document.getElementById('application-form').style.display='block'}</script>`;

export const FORMS: Record<string, string> = {
  "/greenhouse": page("Greenhouse-like", ghForm()),
  "/greenhouse-captcha": page("Captcha", ghForm(`<div class="g-recaptcha" style="width:300px;height:78px">captcha</div>`)),
  "/greenhouse-hidden-captcha": page("Hidden captcha", ghForm(`<div class="g-recaptcha" style="display:none"></div>`)),
  "/greenhouse-unknown-question": page(
    "Unknown Q",
    ghForm(`<div class="field"><label for="bug">Describe the hardest bug you have fixed *</label><textarea id="bug" name="bug" required></textarea></div>`),
  ),
  "/greenhouse-consent": page(
    "Consent",
    ghForm(`<div class="field"><label><input type="checkbox" name="privacy" required> I agree to the candidate privacy policy</label></div>`),
  ),
  "/lever": page(
    "Lever-like",
    `<form id="application-form" action="/submit/lever" method="post" enctype="multipart/form-data">
      <div class="application-question"><label for="name">Full name ✱</label><input id="name" name="name" required aria-required="true"></div>
      <div class="application-question"><label for="lemail">Email ✱</label><input id="lemail" name="email" type="email" required></div>
      <div class="application-question"><label for="lphone">Phone</label><input id="lphone" name="phone"></div>
      <div class="application-question"><label for="org">Current company</label><input id="org" name="org"></div>
      <div class="application-question"><label for="lresume">Resume/CV ✱</label><input id="lresume" name="resume" type="file" required></div>
      <div class="application-question"><label for="li">LinkedIn URL</label><input id="li" name="urls[LinkedIn]"></div>
      <div class="application-question"><label for="comments">Additional information</label><textarea id="comments" name="comments"></textarea></div>
      <button id="btn-submit" type="submit">Submit application</button></form>`,
  ),
  "/workday-login": page(
    "Workday-like",
    `<form id="signin"><label for="u">Email Address</label><input id="u" type="email"><label for="pw">Password</label><input id="pw" type="password"><button>Sign In</button></form>`,
  ),
};

export const CONFIRMATIONS: Record<string, string> = {
  greenhouse: page("Thanks", "<h1>Thank you for applying.</h1><p>Your application has been received.</p>"),
  lever: page("Done", "<h2>Application submitted!</h2><p>Thanks for applying.</p>"),
};
