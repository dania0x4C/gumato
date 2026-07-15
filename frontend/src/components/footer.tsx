import { APP_NAME } from '@/lib/constants';

export function Footer(): JSX.Element {
  return (
    <footer className="border-t border-gray-200 py-8 text-center text-xs text-gray-500">
      &copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.
    </footer>
  );
}
