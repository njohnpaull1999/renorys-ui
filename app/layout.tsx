import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono, Inter } from 'next/font/google'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/components/auth/auth-provider'
import { SignInGate } from '@/components/auth/sign-in-gate'
import './globals.css'

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
})
// The Signature themes' typeface (app/globals.css, [data-signature]). Not preloaded: Classic and
// Modern never use it, so their pages load exactly as before.
const signatureSans = Inter({ subsets: ['latin'], variable: '--font-signature', preload: false })

export const metadata: Metadata = {
  title: 'RENORYS | Microsoft 365 Governance',
  description:
    'Create. Govern. Protect. RENORYS by REN-IT is Microsoft 365 workspace governance for large regulated organisations: create, manage, review and migrate governed workspaces.',
  generator: 'v0.app',
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#22304a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-ui="modern"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${signatureSans.variable} bg-background`}
    >
      <head>
        {/* The chosen theme (components/ui-theme.tsx), applied before paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              // Signature Light and Dark use the Modern screens (data-ui="modern") with data-signature.
              "try{var t=localStorage.getItem('polaris-ui-theme'),r=document.documentElement;if(t==='modern'||t==='classic')r.dataset.ui=t;else if(t==='signature-light'||t==='signature-dark'){r.dataset.ui='modern';r.dataset.signature=t.slice(10);if(t==='signature-dark')r.classList.add('dark')}}catch(e){}",
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <AuthProvider>
          <TooltipProvider>
            <SignInGate>{children}</SignInGate>
          </TooltipProvider>
        </AuthProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
