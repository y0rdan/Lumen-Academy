/**
 * Module overview: Root React application component. It assembles application providers, routing, and the top-level page structure.
 */

import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { CreateDeck } from './pages/CreateDeck'
import { Dashboard } from './pages/Dashboard'
import { Demo } from './pages/Demo'
import { DeckDetail } from './pages/DeckDetail'
import { ExamReadiness } from './pages/ExamReadiness'
import { ExamSimulator } from './pages/ExamSimulator'
import { LegalPage } from './pages/Legal'
import { MissedDrills } from './pages/MissedDrills'
import { PickSet } from './pages/PickSet'
import { Quiz } from './pages/Quiz'
import { StudyGuidePage } from './pages/StudyGuidePage'
import { StudySession } from './pages/Study'
import { TestDeckCreate } from './pages/TestDeckCreate'
import { Profile } from './pages/Profile'

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="demo" element={<Demo />} />
        <Route path="profile" element={<Profile />} />
        <Route path="create" element={<CreateDeck />} />
        <Route path="exam" element={<PickSet kind="exam" />} />
        <Route path="guide" element={<PickSet kind="guide" />} />
        <Route path="flashcards" element={<PickSet kind="cards" />} />
        <Route path="drills" element={<MissedDrills />} />
        <Route path="readiness" element={<ExamReadiness />} />
        <Route path="test" element={<TestDeckCreate />} />
        <Route path="deck/:deckId" element={<DeckDetail />} />
        <Route path="deck/:deckId/exam" element={<ExamSimulator />} />
        <Route path="deck/:deckId/guide" element={<StudyGuidePage />} />
        <Route path="deck/:deckId/study" element={<StudySession mode="deck" />} />
        <Route path="deck/:deckId/quiz" element={<Quiz />} />
        <Route path="review" element={<StudySession mode="review" />} />
        <Route path="legal/:kind" element={<LegalPage />} />
        <Route path="reset" element={<Dashboard />} />
        <Route path="*" element={<Dashboard />} />
      </Route>
    </Routes>
  )
}
