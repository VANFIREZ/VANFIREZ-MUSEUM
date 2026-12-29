import {
  BUSINESS_EMAIL,
  BUSINESS_OWNER_NAME,
  BUSINESS_PHONE_DISPLAY,
} from '../data/catalog';
import type { StorePolicies } from '../types/store';

export const DEFAULT_STORE_POLICIES: StorePolicies = {
  published: false,
  refundPolicy: `Digital Products (PDFs, EPUBs, Guides & Templates):
Because digital files are delivered instantly and cannot be returned once accessed, digital purchases are generally non-refundable. However, if you receive a broken link, corrupted file, or duplicate charge, contact us within 7 days and we will replace the file or resolve the issue promptly.

Physical Products:
If a physical item arrives damaged, defective, or incorrect, notify us within 48 hours of delivery with a clear photo of the item and packaging. We will arrange a replacement or refund where applicable. Returned items must be unused and in their original packaging.`,
  deliveryPolicy: `Digital Orders:
Your PDF, EPUB, or digital download link is delivered electronically to your email address after Flutterwave confirms your payment, and stays available anytime inside the "My Purchases" portal using your purchase email.

Physical Orders:
• Within Enugu State: Usually dispatched within 1–2 business days via local dispatch rider.
• Within Nigeria (Other States): Usually arrives within 3–5 business days via interstate courier after dispatch.
• Outside Africa (International): Usually arrives within 7–14 business days depending on customs clearance and destination country.

Delivery fees are charged once per order based on your selected location at checkout.`,
  privacyPolicy: `What We Collect:
When you place an order, we collect your name, email address, phone number, and (for physical orders) your delivery address so we can fulfill your order and send receipts or tracking updates.

How We Protect Your Information:
Online payments are processed directly by Flutterwave—VANFIREZ MUSEUM never sees or stores your card details or bank PIN. We do not sell, rent, or share your personal information with unrelated third parties.

Contact & Removal:
If you would like to update or remove your contact details, email ${BUSINESS_EMAIL}.`,
  termsOfService: `Orders & Pricing:
All prices on VANFIREZ MUSEUM are listed in Nigerian Naira (₦) and are verified on our server before payment is initialized.

Digital Licensing:
Digital books, guides, and resources are licensed for your personal use only unless a commercial license edition is specifically purchased. Please do not redistribute, resell, or publicly upload paid files.

Support & Disputes:
VANFIREZ MUSEUM is managed by ${BUSINESS_OWNER_NAME} (Enugu State, Nigeria). For any order issue, reach out to ${BUSINESS_EMAIL} or ${BUSINESS_PHONE_DISPLAY}.`,
  faqItems: [
    {
      question: 'How do I get my PDF or EPUB after paying?',
      answer:
        'As soon as Flutterwave confirms your payment, we email your download link(s) to the email you entered at checkout. You can also sign in to "My Purchases" anytime using that same email to re-download your files.',
    },
    {
      question: 'If I buy 3 physical items together, do I pay delivery 3 times?',
      answer:
        'No. You only pay the delivery fee once per order for your chosen location (Enugu State, Within Nigeria, or Outside Africa), as long as all items are checked out together in the same bag.',
    },
    {
      question: 'How do I know when my physical order has shipped?',
      answer:
        'Once your order is packed and handed to the dispatch rider or courier, we update your order status and send you an email with the courier name, tracking code, or rider phone number.',
    },
    {
      question: 'Is online payment safe?',
      answer:
        'Yes. Payments are processed securely through Flutterwave using card, bank transfer, or USSD. Your card details never touch our website.',
    },
    {
      question: 'How do promo codes or private discounts work?',
      answer:
        'If you have a promo code, enter it in the "Promo Code" box inside your Order Summary at checkout and click Apply. If your email was approved for a private offer, it unlocks automatically once you enter your email.',
    },
    {
      question: 'Can I contact a real person if I have a problem?',
      answer: `Yes—contact ${BUSINESS_OWNER_NAME} directly by email (${BUSINESS_EMAIL}), phone (${BUSINESS_PHONE_DISPLAY}), or Telegram using the links in our footer.`,
    },
  ],
};
