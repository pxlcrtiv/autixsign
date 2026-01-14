import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface ProtectedRouteProps {
  children: React.ReactNode;
  adminOnly?: boolean;
}

const ProtectedRoute = ({ children, adminOnly = false }: ProtectedRouteProps) => {
  const { user, loading } = useAuth();
  const [hasAdminAccess, setHasAdminAccess] = useState(false);
  const [checkingRole, setCheckingRole] = useState(adminOnly);

  useEffect(() => {
    const checkUserRole = async () => {
      if (!user || !adminOnly) {
        setHasAdminAccess(true);
        setCheckingRole(false);
        return;
      }

      try {
        // Check if the user has admin role by querying the user_roles table
        const { data, error } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', user.id)
          .eq('role', 'admin')
          .single();

        if (error && error.code !== 'PGRST116') { // PGRST116 is "Row not found"
          console.error('Error checking user role:', error);
          setHasAdminAccess(false);
        } else {
          setHasAdminAccess(!!data); // True if admin record exists
        }
      } catch (err) {
        console.error('Error checking user role:', err);
        setHasAdminAccess(false);
      } finally {
        setCheckingRole(false);
      }
    };

    if (user && adminOnly) {
      checkUserRole();
    } else if (!adminOnly) {
      setHasAdminAccess(true);
      setCheckingRole(false);
    }
  }, [user, adminOnly]);

  if (loading || checkingRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (adminOnly && !hasAdminAccess) {
    // If admin access is required but user is not admin, redirect to dashboard
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;