import { VIEWS, useAppView } from '../../context/AppViewContext'
import HomeScreen from '../../screens/HomeScreen'
import PatientsScreen from '../../screens/PatientsScreen'
import PatientWorkspaceScreen from '../../screens/PatientWorkspaceScreen'
import CreateSessionSummaryScreen from '../../screens/CreateSessionSummaryScreen'
import CreateClinicalDocumentScreen from '../../screens/CreateClinicalDocumentScreen'
import DocumentEditScreen from '../../screens/DocumentEditScreen'
import DocumentsScreen from '../../screens/DocumentsScreen'
import SettingsScreen from '../../screens/SettingsScreen'
import ReportWizardScreen from '../../screens/ReportWizardScreen'
import PatientHomeScreen from '../../screens/PatientHomeScreen'
import WizardChrome from '../wizard/WizardChrome'

// מיפוי בין שם View לרכיב המסך שמציג אותו.
// הוספת מסך חדש בעתיד = שורה אחת כאן, בלי לגעת ב-NavBar או ב-App.
const SCREENS = {
  [VIEWS.HOME]: HomeScreen,
  [VIEWS.PATIENTS]: PatientsScreen,
  [VIEWS.PATIENT_WORKSPACE]: PatientWorkspaceScreen,
  [VIEWS.CREATE_SESSION_SUMMARY]: CreateSessionSummaryScreen,
  [VIEWS.CREATE_CLINICAL_DOCUMENT]: CreateClinicalDocumentScreen,
  [VIEWS.DOCUMENT_EDIT]: DocumentEditScreen,
  [VIEWS.DOCUMENTS]: DocumentsScreen,
  [VIEWS.SETTINGS]: SettingsScreen,
  [VIEWS.WIZARD]: ReportWizardScreen,
  [VIEWS.PATIENT_HOME]: PatientHomeScreen,
}

export default function ContentArea() {
  const { activeView, wizard } = useAppView()
  const ActiveScreen = SCREENS[activeView] ?? PatientsScreen
  // the short step flows (new patient / assessment / session summary / sessions summary): progress bar around their screens
  const inWizard = wizard && (
    activeView === VIEWS.WIZARD ||
    activeView === VIEWS.CREATE_SESSION_SUMMARY ||
    activeView === VIEWS.DOCUMENT_EDIT ||
    activeView === VIEWS.CREATE_CLINICAL_DOCUMENT
  )

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      {inWizard ? <WizardChrome><ActiveScreen /></WizardChrome> : <ActiveScreen />}
    </main>
  )
}
