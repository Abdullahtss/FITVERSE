import type { Metadata } from 'next';
import { IBM_Plex_Sans, Oswald } from 'next/font/google';
import './globals.css';
import { Toaster } from 'react-hot-toast';

const sans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const display = Oswald({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-display',
});

export const metadata: Metadata = {
  title: 'Floor — Avatar coach',
  description: 'Exercise coaching with live pose feedback',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body className="bg-dark-900 text-white min-h-screen antialiased">
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#1c1916',
              color: '#f3ece4',
              border: '1px solid #3a342c',
              borderRadius: '3px',
              fontSize: '13px',
            },
            duration: 3500,
          }}
        />
      </body>
    </html>
  );
}
