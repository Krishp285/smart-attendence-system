-- ============================================================
-- Smart Attendance System - MySQL Schema
-- Supports up to 800 concurrent students
-- ============================================================

CREATE DATABASE IF NOT EXISTS smart_attendance
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE smart_attendance;

-- -------------------------------------------------------
-- Students Table
-- Stores registered student info
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    roll_number VARCHAR(20)  NOT NULL UNIQUE,
    name        VARCHAR(100) NOT NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_roll_number (roll_number)   -- fast login lookup
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Lectures Table
-- Each row represents one active/past lecture session.
-- Only one row should have a non-expired code at a time.
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS lectures (
    lecture_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    attendance_code CHAR(6)      NOT NULL,
    expiry_time     DATETIME     NOT NULL,     -- UTC timestamp
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active       TINYINT(1)   NOT NULL DEFAULT 1,
    INDEX idx_code_active (attendance_code, is_active),
    INDEX idx_expiry (expiry_time)
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Attendance Table
-- One row per (student, lecture) pair — enforced by UNIQUE.
-- This prevents double-marking at the DB level regardless
-- of application-level checks.
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    roll_number VARCHAR(20)  NOT NULL,
    lecture_id  INT UNSIGNED NOT NULL,
    timestamp   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- DB-level uniqueness: one mark per student per lecture
    UNIQUE KEY uq_roll_lecture (roll_number, lecture_id),

    FOREIGN KEY (roll_number) REFERENCES students(roll_number)
        ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (lecture_id)  REFERENCES lectures(lecture_id)
        ON DELETE CASCADE,

    INDEX idx_lecture_id (lecture_id)   -- fast count / list per lecture
) ENGINE=InnoDB;
