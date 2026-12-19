import React from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUserFromCookies } from '@/lib/auth';
import { AdminClient } from '@/components/AdminClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const user = await getCurrentUserFromCookies();
  if (!user) {
    redirect('/login?next=/admin');
  }
  if (user.role !== 'admin') {
    redirect('/dashboard');
  }

  return <AdminClient adminUsername={user.username} />;
}
