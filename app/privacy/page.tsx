import Link from "next/link";
import { TopBar } from "@/components/ui";

const CONTACT = "iffkplanner@gmail.com";
const UPDATED = "11 December 2026";

export default function PrivacyPolicy() {
  return (
    <main>
      <TopBar title="Privacy policy" />
      <div className="largetitle">
        <h1>Privacy policy</h1>
        <p>Last updated {UPDATED}</p>
      </div>

      <article className="legal">
        <section>
          <h2>Who we are</h2>
          <p>
            The IFFK 2026 Planner (“the app”, “we”, “us”) is an independent, free tool made by a festival delegate. It is not the official app of the
            International Film Festival of Kerala and is not run by or affiliated with the Kerala State Chalachitra Academy. We are the data fiduciary
            (data controller) for the personal data described here. Contact: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
          </p>
        </section>

        <section>
          <h2>In short</h2>
          <ul>
            <li>You can use the app without an account. Your lists, ratings and notes are stored on your device.</li>
            <li>We record how the app is used (for example which films are opened and shortlisted) to improve it and to understand what festival-goers want.</li>
            <li>If you sign in with Google, your name and email are stored and your usage is linked to your account.</li>
            <li>We don’t sell your data, show ads or use advertising trackers.</li>
            <li>You can turn off usage sharing, and ask us to delete your data, at any time.</li>
          </ul>
        </section>

        <section>
          <h2>Information we collect</h2>
          <h3>Information you give us</h3>
          <ul>
            <li><b>Google account</b> (only if you sign in): your name, email address and Google account ID.</li>
            <li><b>Your lists</b> (only if you sign in): shortlists, ratings, private notes, screenings you plan to attend and taste preferences, synced so they appear on your other devices.</li>
            <li><b>Reviews</b>: the review text, star rating and the reviewer name you choose. Public reviews are visible to everyone.</li>
            <li><b>Feedback</b>: your message and, if you add one, an email address for our reply.</li>
          </ul>
          <h3>Information collected automatically</h3>
          <ul>
            <li><b>Device identifier</b>: a random ID created by the app and stored on your device. It is not your phone’s hardware ID or advertising ID.</li>
            <li><b>Usage data</b>: screens opened, films viewed, trailers played, shortlist and “Not interested” changes, ratings, screenings picked, searches, filters and sorting, shares (including how a review picture was shared, its shape and style, and opening a shared review link), offline saves, slow or offline page loads, use of the Home cards and the festival recap, app installs, taste preferences and the review hashtags you select, each with a timestamp.</li>
            <li><b>Device information</b>: operating system and browser (read from your browser’s user agent), and whether the app is installed to your home screen.</li>
            <li><b>Referral information</b>: the website or app that sent you here and campaign tags in the link (such as utm_source).</li>
            <li><b>Network information</b>: your IP address is used briefly to prevent abuse. We store only a salted, one-way hash of it, never the address itself.</li>
          </ul>
          <h3>Stored on your device</h3>
          <p>
            The app uses your browser’s local storage, session storage and offline cache to keep your lists, settings and saved film pages. It does not use
            advertising cookies or cross-site tracking. Google sets its own cookies when you sign in, and YouTube may when you play a trailer.
          </p>
        </section>

        <section>
          <h2>How we use it</h2>
          <ul>
            <li>To provide the app: your lists, match scores, schedule planning, offline use and syncing between devices.</li>
            <li>To publish reviews and the festival audience ratings built from them.</li>
            <li>To analyse usage, improve the app and understand demand for films and screenings.</li>
            <li>To keep the app safe: rate limits, spam and abuse prevention, and moderation of reviews.</li>
            <li>To reply to feedback.</li>
          </ul>
          <p>
            If you are not signed in, usage is linked only to your device’s random ID. If you sign in, usage from every device you sign in on is linked to your
            Google account and can be seen, with your name and email, by the app’s administrator. Private notes are never shown in our analytics.
          </p>
        </section>

        <section>
          <h2>Legal basis</h2>
          <p>
            We process personal data with your consent, which you give by using the app and, for account features, by signing in. You can withdraw consent at
            any time as described below; this doesn’t affect processing that took place before.
          </p>
        </section>

        <section>
          <h2>Sharing</h2>
          <p>We don’t sell or rent personal data. We share it only with:</p>
          <ul>
            <li><b>Service providers</b> that run the app for us: Vercel (hosting) and Neon (database), and Google (sign-in). Trailers play from YouTube in its privacy-enhanced mode, or from the film’s distributor, only when you tap play.</li>
            <li><b>Everyone</b>, for what you choose to make public: your reviews and reviewer name.</li>
            <li><b>Authorities</b>, if required by law.</li>
          </ul>
          <p>We may publish aggregated statistics, such as the most shortlisted films, that do not identify anyone.</p>
        </section>

        <section>
          <h2>Where it is stored</h2>
          <p>Data is stored with our service providers, whose servers may be outside India. They process it only on our instructions.</p>
        </section>

        <section>
          <h2>How long we keep it</h2>
          <p>
            We keep personal data for up to 12 months after the festival ends, to plan improvements for the next edition, and then delete it or make it
            anonymous. Data on your device stays until you delete it. Public reviews stay until you or we remove them.
          </p>
        </section>

        <section>
          <h2>Your choices and rights</h2>
          <ul>
            <li><b>Turn off usage sharing</b> in <Link prefetch={false} href="/profile/">Profile</Link>, under Your data. The app then stops sending usage data from that device, apart from one note that sharing is off, so we know to leave you out.</li>
            <li><b>Sign out</b> at any time. Your lists stay on your device.</li>
            <li><b>Delete data on your device</b> by clearing this site’s data in your browser settings.</li>
            <li><b>Access, correct or erase</b> the data we hold about you, or withdraw consent, by emailing <a href={`mailto:${CONTACT}?subject=${encodeURIComponent("Privacy request")}`}>{CONTACT}</a>. We’ll reply within 30 days. Signed-in users should write from the email they sign in with.</li>
            <li>If you’re not satisfied with our response, you can complain to the Data Protection Board of India.</li>
          </ul>
        </section>

        <section>
          <h2>Security</h2>
          <p>
            Data travels over encrypted connections (HTTPS). Sign-in sessions are stored only as hashes, and access to the analytics dashboard is restricted to
            the administrator. No system is perfectly secure, but we take reasonable steps to protect your data.
          </p>
        </section>

        <section>
          <h2>Children</h2>
          <p>The app is meant for festival delegates and is not directed at children. If you are under 18, please use it with the consent of a parent or guardian.</p>
        </section>

        <section>
          <h2>Changes to this policy</h2>
          <p>If we change this policy, we’ll update the date at the top and, for significant changes, tell you in the app.</p>
        </section>

        <section>
          <h2>Contact and grievances</h2>
          <p>For any question or complaint about your data, write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        </section>
      </article>
    </main>
  );
}
