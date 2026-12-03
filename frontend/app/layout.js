import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ReaderProvider } from '@/context/ReaderContext';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import AudioBar from '@/components/reader/AudioBar';
import RouteAccessGuard from '@/components/auth/RouteAccessGuard';

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata = {
  title: 'SANATANA DHARMA – Digital Scripture Library & Knowledge Platform',
  description: 'Preserving and studying authentic Sanskrit scriptures with verified translations in Sanskrit, Telugu, Hindi, and English.',
  keywords: ['Sanatana Dharma', 'Bhagavad Gita', 'Upanishads', 'Rigveda', 'Sanskrit', 'Telugu translation', 'Hindi translation', 'Vedas'],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#121110] text-stone-900 dark:text-stone-100 transition-colors">
        <AuthProvider>
          <ReaderProvider>
            <Navbar />
            <main className="flex-1">
              <RouteAccessGuard>{children}</RouteAccessGuard>
            </main>
            <Footer />
            <AudioBar />
          </ReaderProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
