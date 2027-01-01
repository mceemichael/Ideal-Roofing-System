import type { Metadata } from 'next'
import './staff.css'

export const metadata: Metadata = {
  title: 'Staff Proforma Invoice Portal — Ideal Roofing System',
  description: 'Private internal staff portal for Ideal Roofing System.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
}

export default function StaffRootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  )
}
