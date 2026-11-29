import type { Metadata } from 'next';
import './theme.css';
import './app.css';

export const metadata: Metadata = { title: 'Wealth Pharma DCR', description: 'Daily Call Records, leave plans and approvals' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
