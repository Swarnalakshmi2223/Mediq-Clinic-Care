import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

async function main() {
  if (process.env.ALLOW_DEMO_SEED !== 'true' && process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeding is disabled in production.');
  }

  const devPassword = process.env.DEMO_SEED_PASSWORD || 'MediQDemo!2026';
  const passwordHash = await bcrypt.hash(devPassword, 10);

  const clinic = await prisma.clinic.upsert({
    where: { code: 'MEDIQ-CENTRAL' },
    update: {},
    create: {
      name: 'MediQ Central Clinic',
      code: 'MEDIQ-CENTRAL',
      address: '240 Carewell Avenue, Bengaluru 560001',
      phone: '+91 80 4120 0402',
      timezone: 'Asia/Kolkata',
    },
  });

  const deptInternal = await prisma.department.upsert({
    where: { clinicId_code: { clinicId: clinic.id, code: 'INT_MED' } },
    update: {},
    create: {
      clinicId: clinic.id,
      name: 'Internal Medicine',
      code: 'INT_MED',
      description: 'Primary adult medicine, diabetes, and blood pressure care',
    },
  });

  const deptCardio = await prisma.department.upsert({
    where: { clinicId_code: { clinicId: clinic.id, code: 'CARDIO' } },
    update: {},
    create: {
      clinicId: clinic.id,
      name: 'Cardiology',
      code: 'CARDIO',
      description: 'Heart health, ECG, and hypertension management',
    },
  });

  const deptPediatrics = await prisma.department.upsert({
    where: { clinicId_code: { clinicId: clinic.id, code: 'PEDS' } },
    update: {},
    create: {
      clinicId: clinic.id,
      name: 'Pediatrics',
      code: 'PEDS',
      description: 'Child and adolescent preventive & acute care',
    },
  });

  // 1. Admin Account
  await prisma.user.upsert({
    where: { email: 'admin@mediq.demo' },
    update: {},
    create: {
      email: 'admin@mediq.demo',
      phone: '+919000000001',
      passwordHash,
      fullName: 'Kavita Menon',
      role: UserRole.ADMIN,
    },
  });

  // 2. Clinic Staff Account (handles front-desk AND laboratory workflows)
  await prisma.user.upsert({
    where: { email: 'staff@mediq.demo' },
    update: {},
    create: {
      email: 'staff@mediq.demo',
      phone: '+919000000002',
      passwordHash,
      fullName: 'Deepak Nair',
      role: UserRole.CLINIC_STAFF,
      staffProfile: {
        create: {
          clinicId: clinic.id,
          staffCode: 'STF-101',
          deskName: 'Front Desk & Lab A',
          canLabWork: true,
        },
      },
    },
  });

  // 3. Synthetic Doctors matching Stitch Reference Screens
  const doctorsSeed = [
    {
      email: 'priya.nair@mediq.demo',
      phone: '+919000000011',
      fullName: 'Dr. Priya Nair, MD',
      licenseNumber: 'MED-KA-10421',
      specialty: 'Internal Medicine',
      qualification: 'MD (General Medicine)',
      roomNumber: 'Floor 2, Room 204',
      tokenPrefix: 'A',
      slotDurationMinutes: 20,
      avgConsultMinutes: 18,
      consultationFee: 600,
      departmentId: deptInternal.id,
    },
    {
      email: 'arjun.mehta@mediq.demo',
      phone: '+919000000012',
      fullName: 'Dr. Arjun Mehta, MD',
      licenseNumber: 'MED-KA-10422',
      specialty: 'Cardiology',
      qualification: 'DM (Cardiology)',
      roomNumber: 'Floor 1, Room 108',
      tokenPrefix: 'B',
      slotDurationMinutes: 20,
      avgConsultMinutes: 20,
      consultationFee: 900,
      departmentId: deptCardio.id,
    },
    {
      email: 'elena.rostova@mediq.demo',
      phone: '+919000000013',
      fullName: 'Dr. Elena Rostova, MD',
      licenseNumber: 'MED-KA-10423',
      specialty: 'Pediatrics',
      qualification: 'MD (Pediatrics)',
      roomNumber: 'Floor 1, Room 112',
      tokenPrefix: 'C',
      slotDurationMinutes: 15,
      avgConsultMinutes: 15,
      consultationFee: 550,
      departmentId: deptPediatrics.id,
    },
    {
      email: 'marcus.vance@mediq.demo',
      phone: '+919000000014',
      fullName: 'Dr. Marcus Vance, MD',
      licenseNumber: 'MED-KA-10424',
      specialty: 'Internal Medicine',
      qualification: 'MD (Internal Medicine)',
      roomNumber: 'Floor 2, Room 209',
      tokenPrefix: 'D',
      slotDurationMinutes: 20,
      avgConsultMinutes: 18,
      consultationFee: 650,
      departmentId: deptInternal.id,
    },
  ];

  for (const doc of doctorsSeed) {
    const user = await prisma.user.upsert({
      where: { email: doc.email },
      update: {},
      create: {
        email: doc.email,
        phone: doc.phone,
        passwordHash,
        fullName: doc.fullName,
        role: UserRole.DOCTOR,
        doctorProfile: {
          create: {
            clinicId: clinic.id,
            licenseNumber: doc.licenseNumber,
            specialty: doc.specialty,
            qualification: doc.qualification,
            roomNumber: doc.roomNumber,
            tokenPrefix: doc.tokenPrefix,
            slotDurationMinutes: doc.slotDurationMinutes,
            avgConsultMinutes: doc.avgConsultMinutes,
            consultationFee: doc.consultationFee,
            bio: `Senior ${doc.specialty} specialist at MediQ Central Clinic.`,
            departments: {
              create: [{ departmentId: doc.departmentId }],
            },
          },
        },
      },
      include: { doctorProfile: true },
    });

    if (user.doctorProfile) {
      for (let day = 1; day <= 6; day++) {
        await prisma.doctorSchedule.upsert({
          where: {
            doctorId_dayOfWeek_startTime: {
              doctorId: user.doctorProfile.id,
              dayOfWeek: day,
              startTime: '09:00',
            },
          },
          update: {},
          create: {
            doctorId: user.doctorProfile.id,
            dayOfWeek: day,
            startTime: '09:00',
            endTime: '17:00',
            slotDuration: doc.slotDurationMinutes,
          },
        });
      }
    }
  }

  // 4. Synthetic Demo Patients
  const patientsSeed = [
    {
      email: 'ananya.sharma@mediq.demo',
      phone: '+919000000101',
      fullName: 'Ananya Sharma',
      mrn: 'MQ-4821',
      gender: 'Female',
      bloodGroup: 'O+',
      allergies: 'Penicillin',
    },
    {
      email: 'sonia.kapoor@mediq.demo',
      phone: '+919000000102',
      fullName: 'Sonia Kapoor',
      mrn: 'MQ-5102',
      gender: 'Female',
      bloodGroup: 'A+',
    },
    {
      email: 'rohan.verma@mediq.demo',
      phone: '+919000000103',
      fullName: 'Rohan Verma',
      mrn: 'MQ-3109',
      gender: 'Male',
      bloodGroup: 'B+',
    },
  ];

  for (const pat of patientsSeed) {
    await prisma.user.upsert({
      where: { email: pat.email },
      update: {},
      create: {
        email: pat.email,
        phone: pat.phone,
        passwordHash,
        fullName: pat.fullName,
        role: UserRole.PATIENT,
        patientProfile: {
          create: {
            mrn: pat.mrn,
            gender: pat.gender,
            bloodGroup: pat.bloodGroup,
            allergies: pat.allergies,
          },
        },
      },
    });
  }

  console.log('MediQ synthetic demo seed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
