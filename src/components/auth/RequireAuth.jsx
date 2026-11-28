import { useAuth } from '../../context/AuthContext'
import LoginScreen from '../../screens/LoginScreen'
import OnboardingAgreement from './OnboardingAgreement'

export default function RequireAuth({ children }) {
  const { isAuthenticated, isDemoMode, agreementAccepted, confirmAgreement } = useAuth()

  if (!isAuthenticated) return <LoginScreen />

  // null = still checking; show nothing while the DB round-trip completes
  if (agreementAccepted === null) return null

  if (!agreementAccepted) {
    return <OnboardingAgreement onAccept={confirmAgreement} isDemo={isDemoMode} />
  }

  return children
}
