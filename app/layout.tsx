import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/components/auth/auth-provider'
import { SignInGate } from '@/components/auth/sign-in-gate'
import './globals.css'

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
})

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
      data-ui="classic"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} bg-background`}
    >
      <head>
        {/* The chosen theme (components/ui-theme.tsx), applied before paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('polaris-ui-theme');if(t==='modern'||t==='classic')document.documentElement.dataset.ui=t}catch(e){}",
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
