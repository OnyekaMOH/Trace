import { Link } from "react-router-dom";
import { useDocumentTitle } from "../lib/document-title";

// Privacy notice. It describes what TraceStock actually stores and who else processes it.
// DRAFT: review with a Nigerian data protection adviser before real businesses use the service.
const CONTACT = "[privacy contact email to be added]";

export function Privacy() {
  useDocumentTitle("Privacy notice");
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <main className="mx-auto max-w-2xl space-y-6 text-sm leading-6 text-slate-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Draft: to be reviewed before real use</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Privacy notice</h1>
          <p className="mt-2">TraceStock is a demonstration service with fictional demo data. It is not for real customers yet. This notice explains what personal information the service holds once it is used.</p>
        </div>

        <section aria-labelledby="held">
          <h2 id="held" className="text-base font-semibold text-slate-900">What we hold about you</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Your name and email address, and the organization and role you have in each organization.</li>
            <li>Your password. It is held by Firebase (see below), or as a one-way scrambled value in our database for accounts that have not moved yet. Nobody, including us, can read it.</li>
            <li>Stock records: products, quantities, locations, and each movement with its reason, reference and the name of the person who recorded it.</li>
            <li>An audit log of changes to products, locations, categories, team members and organization settings.</li>
            <li>Sign-in history: each sign-in attempt, its time and result, the browser and device used, and the IP address.</li>
            <li>Active sessions: the device, the sign-in time and the IP address, so you can see and end them.</li>
          </ul>
        </section>

        <section aria-labelledby="others">
          <h2 id="others" className="text-base font-semibold text-slate-900">Who else handles your information</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><strong>Google Firebase (Authentication)</strong> holds the email address and password of accounts that have moved to it, and sends password reset emails. Firebase keeps the email addresses of accounts it holds.</li>
            <li><strong>Render</strong> runs the application, and <strong>Neon</strong> stores the database. Both are third-party hosting providers.</li>
          </ul>
        </section>

        <section aria-labelledby="cookies">
          <h2 id="cookies" className="text-base font-semibold text-slate-900">Cookies and browser storage</h2>
          <p className="mt-2">We use one session cookie, which keeps you signed in. It is needed for the service to work and is removed when you sign out or the session expires. Your appearance choice (light, dark or system) is stored in your browser only. We do not use advertising or tracking cookies.</p>
        </section>

        <section aria-labelledby="keep">
          <h2 id="keep" className="text-base font-semibold text-slate-900">How long we keep it</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Sessions end after 8 hours, or when you sign out or end them.</li>
            <li>Stock and audit records, and sign-in history, are kept so the organization can account for its stock. They cannot be edited or deleted, so a request to erase them may have to be refused.</li>
            <li>Temporary keys that prevent a repeated save are deleted after 7 days.</li>
          </ul>
        </section>

        <section aria-labelledby="rights">
          <h2 id="rights" className="text-base font-semibold text-slate-900">Your rights</h2>
          <p className="mt-2">You can ask to see the information we hold about you, to have it corrected, or to object to how it is used. Send requests to {CONTACT}. You can also complain to the Nigeria Data Protection Commission.</p>
        </section>

        <p className="pt-2">
          <Link to="/login" className="font-medium text-teal-800 underline underline-offset-2">Back to sign in</Link>
        </p>
      </main>
    </div>
  );
}
