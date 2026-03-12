export default function HomePage() {
  return (
    <div className="page home-page">
      <section className="hero-card">
        <p className="eyebrow">Smart Attendance System</p>
        <h1>Choose Your Portal</h1>
        <p className="hero-copy">
          Student and teacher access are separated. Students can only mark attendance and view their own history. Teachers can manage sessions and reports.
        </p>

        <div className="portal-grid">
          <a href="#/student" className="portal-tile">
            <span className="portal-kicker">Student</span>
            <h2>Student Portal</h2>
            <p>Login with roll number, mark attendance, and review your session history.</p>
          </a>

          <a href="#/teacher" className="portal-tile portal-tile-teacher">
            <span className="portal-kicker">Teacher</span>
            <h2>Teacher Portal</h2>
            <p>Login with teacher credentials, run live sessions, and view day-wise attendance sheets.</p>
          </a>
        </div>
      </section>
    </div>
  );
}