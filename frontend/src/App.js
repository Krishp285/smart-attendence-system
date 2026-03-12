/**
 * App.js
 * ------
 * Hash-based routing without an external router.
 */

import { useState, useEffect } from "react";
import HomePage from "./pages/HomePage";
import StudentPage from "./pages/StudentPage";
import TeacherPortal from "./pages/TeacherPortal";
import "./styles.css";

export default function App() {
  const [page, setPage] = useState(getPage());

  function getPage() {
    const hash = window.location.hash || "#/";
    if (hash === "#/student") return "student";
    if (hash === "#/teacher") return "teacher";
    return "home";
  }

  useEffect(() => {
    const onHash = () => setPage(getPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      {page === "home" && <HomePage />}
      {page === "student" && <StudentPage />}
      {page === "teacher" && <TeacherPortal />}
    </div>
  );
}
