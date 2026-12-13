import { plans } from './plans.ts'

export const legalPages = {
  '/terms': [
    'Terms of Service | Persio.dev',
    'Business terms for using Persio.dev, connecting agents, claiming databases and buying recurring subscriptions from Devoile.',
  ],
  '/privacy': [
    'Privacy Policy | Persio.dev',
    'How Devoile handles workspace, document, payment and technical data, and how to exercise your privacy rights.',
  ],
  '/refunds': [
    'Cancellation and refund policy | Persio.dev',
    'How to cancel a monthly Persio.dev plan, correct billing errors or request a refund.',
  ],
  '/legal': [
    'Legal notice | Persio.dev',
    'Publisher, service provider and contact information for the hosted Persio.dev service.',
  ],
}
export type LegalPath = keyof typeof legalPages
function Contact() {
  return <a href="mailto:contact@devoile.net">contact@devoile.net</a>
}
function Publisher() {
  return (
    <p>
      Devoile operates Persio.dev from Bonamoussadi, Douala, Cameroon. Email <Contact /> or call{' '}
      <a href="tel:+237682015063">+237 6 82 01 50 63</a>.
    </p>
  )
}
const fees =
  'Personal costs USD ' +
  plans.personal.price +
  ' per month. Developer costs USD ' +
  plans.developer.price +
  ' per month.'
function Terms() {
  return (
    <>
      <h1>Terms of Service</h1>
      <Publisher />
      <p>
        These terms cover the hosted Persio.dev service. They apply to professional use only. “You” means the
        business or independent professional using the service. When you accept these terms, you confirm that
        you can bind that business. If you connect an automated agent, you are responsible for its
        instructions, access and actions.
      </p>
      <h2>1. Starting with an agent</h2>
      <p>
        An agent can create a database without a human account. Anyone who holds its initial administrator
        secret can manage the database. Anyone with the unused claim link can take ownership. Share that link
        privately with the intended owner. Before claiming, check the database name, document count and keys.
        Claiming revokes the initial administrator secret and every unselected agent key. The database URL
        stays the same.
      </p>
      <h2>2. Access and responsibilities</h2>
      <p>
        Keep workspace keys in a password manager and API tokens in a secret store. A workspace key grants
        access to the console and, where applicable, billing management. We cannot recover the original key.
        Use narrowly scoped tokens for agents. Revoke compromised tokens promptly and report suspected misuse
        to <Contact />. If you lose access, we may require proof of control before assisting you.
      </p>
      <p>
        Do not use the service for unlawful activity, unauthorized access, interference, malicious software or
        attempts to bypass limits. Do not store card numbers, authentication credentials, regulated health
        records or other sensitive personal data. Do not use Persio.dev as your only copy of critical data.
      </p>
      <h2>3. Data and licenses</h2>
      <p>
        You retain your rights to your content. You authorize Devoile to store, copy, transmit and process it
        only to provide, secure and support the service and comply with law. You are responsible for the data
        you collect, your legal basis and the instructions you give agents. If your use requires a data
        processing agreement or transfer safeguards, contact us and arrange them before uploading personal
        data. The <a href="/privacy">Privacy Policy</a> explains our handling of data.
      </p>
      <p>
        These terms govern the hosted service. Code you obtain separately from a repository is governed by any
        license accompanying that code. Third-party clients and AI providers have their own terms.
      </p>
      <h2>4. Plans and ordering</h2>
      <p>
        Free has no recurring charge. {fees} The listed amounts include any taxes Devoile charges. There are
        no delivery fees or automatic usage charges. A bank may charge currency conversion fees. See{' '}
        <a href="/pricing">pricing and limits</a> before ordering. Usage counts across the workspace, and
        monthly API quotas reset at the start of each UTC calendar month.
      </p>
      <p>
        Review your plan, accept these terms and open Stripe Checkout. You can go back and change your choice
        before submitting payment. Your paid subscription begins once Stripe confirms activation. The
        subscription renews automatically each month until canceled. The billing portal provides invoices,
        payment method updates and cancellation. Payment details go directly to Stripe.
      </p>
      <h2>5. Changes, cancellation and nonpayment</h2>
      <p>
        Changes made in the Stripe portal can result in a prorated charge or credit. Review the amount before
        confirming. You can cancel at any time for the end of the current paid period. If payment fails, paid
        access may be restricted until payment is resolved. When you return to Free, excess usage can prevent
        further writes or database creation. Downgrading alone does not erase stored records. See our{' '}
        <a href="/refunds">cancellation and refund policy</a>.
      </p>
      <h2>6. Availability and ending service</h2>
      <p>
        We may maintain or update the service and restrict access to prevent abuse, protect data or comply
        with law. We will give notice where practical and allow a reasonable opportunity to correct a breach
        where safe. We make no uptime or recovery commitment unless separately agreed in writing. Export your
        data regularly. To close a workspace, cancel any subscription, export what you need and contact us.
        Closing a browser or deleting a document does not cancel a subscription.
      </p>
      <h2>7. Liability and disputes</h2>
      <p>
        Each party is responsible for direct loss resulting from its breach under applicable law. To the
        extent permitted by law, neither party is liable for indirect or consequential loss. Nothing here
        excludes liability that cannot lawfully be limited. The laws of Cameroon apply, subject to mandatory
        protections. Contact us first to seek a resolution. Unresolved disputes may be brought before the
        competent courts under applicable law.
      </p>
      <h2>8. Updates</h2>
      <p>
        We will date changes on this page and give notice of material changes through the service or available
        contact details before they apply. Price changes apply prospectively after notice. You can cancel
        before renewal. Save or print a copy for your records.
      </p>
    </>
  )
}
function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <Publisher />
      <p>
        Devoile determines how account, support, security and billing information is used. When a business
        stores data about other people in its databases, that business determines the purpose and instructions
        for processing. We host the content on its behalf. If you are a customer of that business, contact it
        first about the records it controls.
      </p>
      <h2>Information and purposes</h2>
      <p>
        <strong>Workspaces and agents.</strong> We process identifiers, hashed credentials, sessions, key
        permissions, claim status and usage counters to provide access, enforce quotas and protect accounts.
        We process an email address if you use email sign-in, contact us or provide one for billing. We do not
        need an email to create a database through the API.
      </p>
      <p>
        <strong>Customer content.</strong> You or your agents provide names, JSON documents, versions and
        descriptions. We process this content to store, search, update, export and restore records. Activity
        logs include actions, dates and identifiers. We do not use database content to train AI models. An
        agent you authorize can send information to other providers under your instructions.
      </p>
      <p>
        <strong>Billing.</strong> Stripe processes checkout information, payment details, billing contact
        information and invoices. Persio.dev records customer, checkout, subscription and event identifiers,
        plan, acceptance of terms and payment status. Our application does not receive full card numbers or
        card security codes.
      </p>
      <p>
        <strong>Operations.</strong> Servers process IP addresses, request headers and technical errors to
        route traffic, limit abuse and diagnose failures. We process support correspondence to respond to
        questions. We rely on providing the contracted service, our legitimate interests in reliability and
        security where permitted, legal obligations and consent where required.
      </p>
      <h2>Cookies and browser storage</h2>
      <p>
        The console uses a secure, HTTP-only session cookie lasting up to 30 days. Sign out to invalidate it.
        Browser storage remembers language, display preferences and the last database. During a billing
        redirect a claim token may be held in session storage for the handoff. The console rejects it after an
        hour and removes it when reopened. Clear site data to remove local preferences. Blocking necessary
        cookies prevents sign-in. We do not use advertising cookies. Stripe operates its own payment pages
        under its <a href="https://stripe.com/privacy">privacy policy</a>.
      </p>
      <h2>Recipients and international processing</h2>
      <p>
        Access is limited to authorized personnel, your authorized users and agents, infrastructure providers
        such as Contabo, DNS provider Cloudflare, payment provider Stripe and email providers as needed for
        their functions. We may disclose data when legally required or to protect rights. We do not sell
        personal data. Processing and storage can occur outside Cameroon. Contact us about hosting location,
        recipients and the safeguards applicable to your use before transferring regulated data.
      </p>
      <h2>Retention and erasure</h2>
      <p>
        Workspace and database records persist until erased. Unclaimed databases do not expire automatically.
        Deleting a document can leave earlier versions available for recovery. Request permanent removal of
        records and history separately. We keep access and activity records while needed for the workspace and
        remove or de-identify them when it is closed, subject to legal holds and accounting obligations.
        Payment records are retained for applicable accounting, tax and dispute periods. Support messages are
        kept for the time needed to resolve and document your request.
      </p>
      <p>
        Where email codes are enabled, they expire after ten minutes. Expired sign-in codes and sessions are
        cleared by an hourly cleanup. If a record is in a backup, it may remain until that backup is replaced.
        We do not promise recovery of lost keys. Keep an independent export of important data.
      </p>
      <h2>Your choices and rights</h2>
      <p>
        You may decline to provide data or object to sharing. Some functions cannot operate without required
        information. Depending on applicable law, you may request access, correction, erasure, restriction or
        portability, object to processing or disclosure, withdraw consent, give instructions for data after
        death and challenge an automated decision. Quota and subscription checks use usage totals and payment
        status to allow or limit actions. You may request human review. We do not profile people for
        advertising.
      </p>
      <p>
        Write to <Contact /> with the relevant workspace or invoice reference. We may ask for proof of
        authority. Never send a secret, claim link or payment card number. You may complain to the competent
        data protection authority. We will update this notice and explain material changes as our practices
        evolve.
      </p>
    </>
  )
}
function Refunds() {
  return (
    <>
      <h1>Cancellation and refunds</h1>
      <p>
        These rules cover professional subscriptions sold by Devoile. {fees} Both renew automatically every
        month. Free workspaces incur no subscription charge.
      </p>
      <h2>Cancel before the next renewal</h2>
      <p>
        Open the <a href="/app?billing=plans">console</a>, choose Account &amp; billing, then Manage
        subscription and invoices. In Stripe, select the cancellation option and confirm. Check the end date
        shown in the portal. You keep paid access until that date, then the workspace returns to Free. Export
        data before changing plans if you exceed the new limits.
      </p>
      <h2>Charges and credits</h2>
      <p>
        Cancellation stops future renewals. We generally do not refund an unused part of a billing period. A
        plan change may create a prorated charge or credit on an invoice. This policy does not limit mandatory
        legal rights. We correct verified duplicate or erroneous charges.
      </p>
      <h2>Request help or a refund</h2>
      <p>
        Email <Contact /> with the billing email, invoice reference, date and reason. If you lost access,
        include a request to stop renewal. Do not send card details or private keys. We verify the request and
        explain the outcome by email. Approved refunds go through Stripe to the original payment method. The
        time to appear depends on the bank or payment provider.
      </p>
    </>
  )
}
export function Legal({ path }: { path: LegalPath }) {
  return (
    <article className="legal">
      <small>Persio.dev / Business services</small>
      {path === '/terms' ? (
        <Terms />
      ) : path === '/privacy' ? (
        <Privacy />
      ) : path === '/refunds' ? (
        <Refunds />
      ) : (
        <>
          <h1>Legal notice</h1>
          <Publisher />
          <h2>Hosted service</h2>
          <p>
            Devoile is the publisher and provider of this hosted database service for professional use. It
            handles service, billing and privacy requests. The application and database run on Contabo
            infrastructure. Stripe provides the hosted payment and subscription portal.
          </p>
          <h2>Contact</h2>
          <p>
            Write to Devoile, Bonamoussadi, Douala, Cameroon or email <Contact />. Include a reference and a
            description of the issue. Keep passwords, database keys and claim links private.
          </p>
        </>
      )}
      <p className="legalDate">Effective December 13, 2026</p>
      <div className="legalLinks">
        {Object.entries(legalPages)
          .filter(([url]) => url !== path)
          .map(([url, [title]]) => (
            <a key={url} href={url}>
              {title.split(' |')[0]}
            </a>
          ))}
      </div>
    </article>
  )
}
