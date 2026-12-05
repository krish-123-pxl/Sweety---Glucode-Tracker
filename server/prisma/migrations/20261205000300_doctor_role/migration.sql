CREATE TYPE "UserRole" AS ENUM ('PATIENT', 'DOCTOR');
ALTER TABLE users ADD COLUMN role "UserRole" NOT NULL DEFAULT 'PATIENT';
CREATE TABLE doctor_patients (
  doctor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (doctor_id, patient_id),
  CHECK (doctor_id <> patient_id)
);
