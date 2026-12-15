import type { Metadata, Viewport } from 'next'
import { Cinzel, Lato } from 'next/font/google'
import Script from 'next/script'
import './globals.css'
import { SITE_ORIGIN } from '@/lib/site'

const cinzel = Cinzel({
  subsets: ['latin'],
  variable: '--font-playfair',
  weight: ['400', '700', '900'],
  display: 'swap',
})

const lato = Lato({
  subsets: ['latin'],
  weight: ['300', '400', '700', '900'],
  variable: '--font-lato',
  display: 'swap',
})

/**
 * Zoom is deliberately unrestricted.
 *
 * Do NOT add `maximumScale` or `userScalable: false` here. Pinch-to-zoom is an
 * accessibility requirement (WCAG 2.1 SC 1.4.4 Resize Text), and low-vision
 * readers rely on it. Horizontal containment is handled in globals.css with
 * `overflow-x: clip`, which clips the *layout* viewport only and leaves
 * pinch-zoom panning of the *visual* viewport fully intact.
 *
 * `viewport-fit` is intentionally left at its default: the tabbed SPA at `/`
 * is a full-bleed 100dvh layout, and `cover` would push it under the notch.
 */
export const viewport: Viewport = {
  themeColor: '#1a1a1a',
  width: 'device-width',
  initialScale: 1,
}

export const metadata: Metadata = {
  title: {
    default: 'Magnolia Thai Restaurant | Authentic Thai Cuisine | Milwaukie, OR',
    template: '%s | Magnolia Thai Restaurant',
  },
  description:
    'Authentic, family-owned Thai restaurant in Milwaukie, Oregon. Savor traditional dishes — Pad Thai, Drunken Noodles, Pineapple Fried Rice, Massaman Curry, Tom Kha — crafted with family recipes and fresh local ingredients.',
  keywords: [
    'Thai restaurant Milwaukie Oregon',
    'authentic Thai food Portland',
    'pad thai Milwaukie',
    'drunken noodles Oregon',
    'pineapple fried rice',
    'massaman curry Portland',
    'tom kha Milwaukie',
    'Magnolia Thai',
    'Thai restaurant Oregon',
    'best Thai Milwaukie',
    'family Thai restaurant Portland',
    'Thai food SE Portland',
  ],
  authors: [{ name: 'Magnolia Thai Restaurant' }],
  creator: 'Magnolia Thai Restaurant',
  publisher: 'Magnolia Thai Restaurant',
  metadataBase: new URL(SITE_ORIGIN),
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_ORIGIN,
    siteName: 'Magnolia Thai Restaurant',
    title: 'Magnolia Thai Restaurant | Authentic Thai Cuisine | Milwaukie, OR',
    description:
      'Authentic, family-owned Thai restaurant in Milwaukie, Oregon. Traditional recipes, fresh local ingredients, house-made sauces.',
    images: [
      {
        url: '/images/og-magnolia-thai.jpg',
        width: 1200,
        height: 630,
        alt: 'Magnolia Thai Restaurant Milwaukie Oregon — signature Pad Thai with tiger prawns and roasted peanuts',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Magnolia Thai Restaurant | Authentic Thai Cuisine | Milwaukie, OR',
    description:
      'Authentic, family-owned Thai restaurant in Milwaukie, Oregon. Traditional recipes, fresh local ingredients.',
    images: ['/images/og-magnolia-thai.jpg'],
  },
  other: { 'dineably-notices': '1.1.0' },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${cinzel.variable} ${lato.variable}`}>
      <body className="antialiased">
        {children}
        <Script
          strategy="afterInteractive"
          data-site="magnolia-thai-pdx"
          src="/dineably/notices-1.1.0.js"
        />
        <Script
          strategy="afterInteractive"
          data-site="magnolia-thai-pdx"
          src="https://analytics.dineably.com/public/tracker.js?site=magnolia-thai-pdx"
        />
      </body>
    </html>
  )
}
