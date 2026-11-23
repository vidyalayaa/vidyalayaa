# VIDYALAYAA: A Multi-Tenant School Management SaaS Platform with Concurrent Edge IoT/NFC Attendance Ingestion, Real-Time Parent Notifications, and Zero-PII AI-Powered Academic Intelligence

---

## 1. COVER PAGE

```
========================================================================================
                          A PROJECT SYNOPSIS REPORT ON

                                  VIDYALAYAA
      A Multi-Tenant School Management Software-as-a-Service Platform with
       Concurrent Edge IoT/NFC Attendance Ingestion, Real-Time Parent
             Notifications, and Zero-PII AI Academic Intelligence

              Submitted in partial fulfillment of the requirements 
                  for the award of the degree of

                       BACHELOR OF TECHNOLOGY
                                  IN
                        INFORMATION TECHNOLOGY

========================================================================================

SUBMITTED BY:
  Anubhav Singh
  University Roll No.: 2101330130024
  Department of Information Technology

UNDER THE GUIDANCE OF:
  Project Supervisor & Technical Evaluation Committee
  Faculty of Engineering & Technology
  Academic Year: 2026 – 2027
========================================================================================
```

---

## 2. CERTIFICATE

This is to certify that the project synopsis report entitled **"VIDYALAYAA: A Multi-Tenant School Management Software-as-a-Service Platform with Concurrent Edge IoT/NFC Attendance Ingestion, Real-Time Parent Notifications, and Zero-PII AI-Powered Academic Intelligence"**, submitted by **Anubhav Singh** (University Roll No. **2101330130024**) in partial fulfillment of the requirements for the award of the degree of **Bachelor of Technology in Information Technology**, is a bona fide record of independent engineering research and software architecture carried out under our supervision and guidance.

The architectural specifications, database schemas, full-stack micro-monolithic codebase, concurrency control mechanisms, hardware firmware interfaces, and verification suites documented herein have been thoroughly inspected and evaluated. The project satisfies the technical standards, rigorous academic requirements, and engineering ethics prescribed by the Department of Information Technology.

<br>

```
____________________________                    ____________________________
Internal Project Guide                          Head of the Department
Department of Information Technology            Department of Information Technology
Faculty of Engineering & Technology             Faculty of Engineering & Technology

Date: November 23, 2026                         Date: November 23, 2026
Place: Campus                                   Place: Campus
```

---

## 3. DECLARATION

I hereby declare that this project synopsis report entitled **"VIDYALAYAA: A Multi-Tenant School Management Software-as-a-Service Platform with Concurrent Edge IoT/NFC Attendance Ingestion, Real-Time Parent Notifications, and Zero-PII AI-Powered Academic Intelligence"** represents my own authentic and original engineering work carried out under the academic supervision of the faculty mentors of the Department of Information Technology.

I explicitly affirm that:
1. The technical analyses, architectural specifications, database migrations, cryptographic models, API contracts, mathematical attendance folding algorithms, and concurrency safeguards described in this document represent the actual implementation of the Vidyalayaa repository.
2. The implementation avoids synthetic mock fixtures in production paths; all business capabilities are backed by authoritative PostgreSQL transactions and server-enforced authorization.
3. Any intellectual property, open-source libraries, cloud frameworks, and hardware specifications referenced have been formally cited and credited in the references.
4. This report has not been submitted previously to any university, college, or examining authority for the award of any degree, diploma, or academic honor.

<br>

```
____________________________
Anubhav Singh
University Roll No.: 2101330130024
Department of Information Technology
Faculty of Engineering & Technology

Date: November 23, 2026
Place: Campus
```

---

## 4. ACKNOWLEDGEMENT

The realization of this comprehensive engineering project and technical synopsis would not have been possible without the invaluable guidance, constructive criticism, and generous support of numerous individuals and mentors.

First and foremost, I express my sincere gratitude to my **Project Supervisor** and faculty mentors in the Department of Information Technology for their steadfast encouragement, technical insights, and incisive feedback throughout the lifecycle of this project. Their guidance on distributed systems, multi-tenant database isolation, concurrency controls, and secure software development profoundly shaped the architectural foundations of Vidyalayaa.

I extend my deepest appreciation to the **Head of the Department** and the academic faculty for providing the computing infrastructure, engineering laboratory facilities, and an intellectually rigorous environment conducive to deep technical inquiry.

I also wish to thank the open-source software engineering community, particularly the maintainers of Node.js, TypeScript, PostgreSQL, Supabase, React, and TanStack, whose robust frameworks and transparent documentation formed the building blocks of this modern web and cloud architecture.

Finally, I owe an immeasurable debt of gratitude to my family and peers for their continuous moral support, patience, and encouragement during long hours of research, design, coding, and documentation.

---

## 5. ABSTRACT

Modern educational institutions require dependable, real-time, and strictly isolated management software to coordinate complex academic operations, ensure physical student safety, maintain accurate financial records, and provide actionable academic feedback. Traditional legacy school ERP systems suffer from critical architectural deficiencies: they operate on fragile shared-database models lacking cryptographically enforced tenant isolation, depend on error-prone manual attendance tracking that creates high administrative overhead, fail to handle concurrent multi-gate arrivals gracefully, and offer rigid, uninformative grade sheets that lack personalized learning insights.

This project presents **VIDYALAYAA**, an enterprise-grade, multi-tenant School Management Software-as-a-Service (SaaS) platform engineered from the ground up to solve these systemic challenges. Built on a modular monolithic architecture, Vidyalayaa combines a responsive React 18 single-page application (hosted on Firebase CDN) with an asynchronous Express.js REST API service (running on Render) and an authoritative PostgreSQL 17 database cluster (managed via Supabase).

A primary technical innovation of Vidyalayaa is its hardware-integrated attendance subsystem. Utilizing custom ESP32/PN532 edge IoT microcontrollers equipped with precision DS3231 Real-Time Clocks and persistent LittleFS flash event queues, student smart cards are scanned at school gates. Events are ingested over TLS using a robust idempotency protocol that guarantees duplicate suppression, clock skew tolerance, and out-of-order event reconstruction. The server-side Attendance Engine deterministically folds raw events into daily attendance and movement states under transactional row-level locks (`SELECT ... FOR UPDATE`), concurrently generating transactional outbox records. A decoupled Render background worker leasably drains this outbox using PostgreSQL `FOR UPDATE SKIP LOCKED` queries, dispatching push notifications to parents via Firebase Cloud Messaging without blocking real-time HTTP event ingestion.

Furthermore, Vidyalayaa establishes a state-of-the-art multi-tenant defense-in-depth security model. Logical isolation is guaranteed across five distinct layers: JWT identity validation, server-side membership lookup, granular role-based access control (RBAC), transactional tenant context injection (`SET LOCAL app.current_school_id`), and database-level FORCED Row-Level Security (RLS) accompanied by composite foreign keys `(school_id, id)`. To bridge pedagogy and artificial intelligence securely, an Academic Intelligence Engine integrates Cloudflare Workers AI (`@cf/openai/gpt-oss-20b`) using a novel zero-PII architectural pattern that abstracts student identities into indexed mathematical descriptors (`[S1]`, `[S2]`), preventing privacy leakage while generating personalized 7-day revision timetables and weakness analyses.

The platform was thoroughly verified using a comprehensive testing pyramid comprising 125+ automated unit and integration tests across 22 test suites, PGlite WebAssembly database tests, end-to-end browser workflows in Playwright across desktop and mobile viewports, and simulated 5,000-event multi-reader concurrency stress tests. Vidyalayaa delivers an ultra-scalable, reliable, and secure foundation for modern connected educational ecosystems.

**Keywords:** Multi-Tenant SaaS, Row-Level Security (RLS), IoT Attendance, ESP32, PN532 NFC, Concurrency Control, Idempotency, Transactional Outbox, Zero-PII AI, Academic Intelligence, Cloudflare Workers AI.

---

## 6. TABLE OF CONTENTS

| Section No. | Section / Chapter Title | Page Reference |
| :--- | :--- | :--- |
| **1** | **Cover Page** | i |
| **2** | **Certificate** | ii |
| **3** | **Declaration** | iii |
| **4** | **Acknowledgement** | iv |
| **5** | **Abstract** | v |
| **6** | **Table of Contents** | vi |
| **7** | **List of Figures and Tables** | vii |
| **8** | **Introduction** | 1 |
| **9** | **Project Overview** | 3 |
| **10** | **Problem Statement** | 4 |
| **11** | **Objectives of the Project** | 6 |
| **12** | **Scope of the Project** | 7 |
| **13** | **Existing System and Its Limitations** | 9 |
| **14** | **Proposed System Architecture** | 11 |
| **15** | **Feasibility Study (Technical, Operational, Economic, Schedule)** | 13 |
| **16** | **Requirement Analysis and Domain Modeling** | 15 |
| **17** | **Functional Requirements (7 Core Subsystems)** | 17 |
| **18** | **Non-Functional Requirements (Performance, Security, Reliability)** | 20 |
| **19** | **Technology Stack and Development Tooling** | 22 |
| **20** | **System Architecture and Multi-Tenant Isolation** | 25 |
| **21** | **Database Design, Relational Modeling & Schema** | 28 |
| **22** | **Entity-Relationship (ER) Diagram & Cardinality** | 31 |
| **23** | **Data Flow Diagrams (DFD Level 0, Level 1, Level 2)** | 33 |
| **24** | **Use Case Diagrams Across All Six User Roles** | 36 |
| **25** | **Authentication, Session Management, and MFA Lifecycle** | 38 |
| **26** | **Role-Based Access Control (RBAC) and Scopes** | 40 |
| **27** | **Detailed Module Descriptions (15+ Implemented Subsystems)** | 42 |
| **28** | **Backend and REST API Architecture** | 47 |
| **29** | **Supabase Integration (PostgreSQL, Storage, Auth)** | 50 |
| **30** | **AI-Powered Result Analysis & Zero-PII Architecture** | 52 |
| **31** | **Security Implementation, Cryptography & Threat Mitigation** | 55 |
| **32** | **User Interface, Dashboard Design & Verified Screenshots** | 58 |
| **33** | **Implementation Details & Core Algorithmic Pseudocode** | 63 |
| **34** | **Testing Methodology and Quality Assurance Strategy** | 66 |
| **35** | **Test Cases, Concurrency Results & Verification Evidence** | 68 |
| **36** | **Technical Challenges and Engineering Solutions** | 71 |
| **37** | **Advantages and Inherent System Limitations** | 73 |
| **38** | **Future Enhancements and Engineering Roadmap** | 75 |
| **39** | **Conclusion and Technical Summary** | 77 |
| **40** | **References and Academic Bibliography** | 79 |

---

## 7. LIST OF FIGURES AND TABLES

### List of Figures

| Figure No. | Figure Caption / Technical Description |
| :--- | :--- |
| **Figure 1** | Vidyalayaa - High-Level System Architecture and Component Tiers |
| **Figure 2** | Multi-Tenant Logical Isolation and Defense-in-Depth Architecture |
| **Figure 3** | Authoritative PostgreSQL Database Entity-Relationship (ER) Schema |
| **Figure 4** | Data Flow Diagram (DFD) Level 0: System Context Diagram |
| **Figure 5** | Data Flow Diagram (DFD) Level 1: Subsystem Functional Decomposition |
| **Figure 6** | Data Flow Diagram (DFD) Level 2: NFC Attendance Engine & Notification Outbox |
| **Figure 7** | Unified Use Case Diagram Across All Six User Personas |
| **Figure 8** | Authentication, Session Lifecycle, and Multi-Factor Enforcement Workflow |
| **Figure 9** | Multi-Device Attendance Concurrency and Deterministic State Engine |
| **Figure 10** | Examination Lifecycle, Mark Entry, and Result Publication Workflow |
| **Figure 11** | AI-Powered Academic Intelligence and Zero-PII Processing Pipeline |
| **Figure 12** | Principal Dashboard and School-Wide Operational Analytics (Desktop) |
| **Figure 13** | Student Directory and Admission Management Interface (Desktop) |
| **Figure 14** | Subject Examination Mark Entry and Instant Score Tracking (Desktop) |
| **Figure 15** | Class-Wise Academic Results and Grade Distribution Analysis (Desktop) |
| **Figure 16** | Class Timetable and Lecture Schedule Management (Desktop) |
| **Figure 17** | School Fee Structure, Installment Schedules, and Payment Ledger (Desktop) |
| **Figure 18** | Academic Calendar and School Event Scheduling (Desktop) |
| **Figure 19** | Parent Workspace and Homework Diary Interface (Desktop) |
| **Figure 20** | User Account Login Sessions and Multi-Factor Security Interface (Desktop) |
| **Figure 21** | Multi-Student Parent Workspace and Child Overview (Desktop) |
| **Figure 22** | Bulk Student CSV Import and Validation Progress (Desktop) |

### List of Tables

| Table No. | Table Caption / Technical Description |
| :--- | :--- |
| **Table 1** | Core Technology Stack and Architecture Summary |
| **Table 2** | Six User Roles and Comprehensive Permission Matrix |
| **Table 3** | Multi-Tenancy Defense-in-Depth Security Layers |
| **Table 4** | Authoritative Relational Database Tables and Key Constraints |
| **Table 5** | Core API Endpoint Catalogue and Security Specifications |
| **Table 6** | Attendance State Dimensions and Trust Classifications |
| **Table 7** | Academic Intelligence System Prompt and Fact Extraction Schema |
| **Table 8** | Security Controls and Threat Mitigation Strategies |
| **Table 9** | Comprehensive Automated Test Suite Summary |
| **Table 10** | 5,000-Event Concurrency Stress Test Results |
| **Table 11** | Requirement Traceability Matrix (RTM) |

---

## 8. INTRODUCTION

The administrative, operational, and pedagogical management of educational institutions constitutes one of the most operationally intricate and data-sensitive domains in contemporary society. Modern primary, secondary, and senior secondary schools are responsible not only for providing high-caliber academic instruction but also for safeguarding the physical security, whereabouts, and well-being of thousands of enrolled children every single day.

Traditionally, educational operations have relied upon disconnected administrative silos: physical paper roll call registers for attendance, local spreadsheets or legacy desktop applications for student records, paper receipts for fee collection, and physical notice boards for parent communication. These antiquated mechanisms are plagued by severe structural limitations:
- **Administrative Drag:** Teachers expend 10 to 15 minutes of valuable instructional time every morning calling out roll registers and manually entering tallies into administrative logs.
- **Critical Communication Latencies:** Parents remain uninformed regarding their child's safe arrival at the school gates until hours after school commences, creating severe safety vulnerabilities during morning transit.
- **Data Integrity Failures:** Manual attendance and examination mark recording frequently suffer from transcription errors, unmonitored proxy marking, retrofitted records, and paper deterioration.
- **Fragmented Data Ecosystems:** Academic progress, fee arrears, and daily attendance exist in disconnected databases, preventing holistic academic evaluations or early intervention for struggling students.

The convergence of low-cost, high-reliability edge Internet of Things (IoT) hardware, ubiquitous cloud computing infrastructure, and mature modern web standards offers a profound opportunity to revolutionize school administration. However, developing an enterprise-grade School Management System requires solving non-trivial distributed systems challenges:
1. **Multi-Tenancy at Scale:** Enabling hundreds of independent partner schools to share a unified cloud deployment economically while providing mathematically absolute guarantees of data isolation.
2. **Concurrent Multi-Gate Ingestion:** Ingesting thousands of smart card taps within minutes from multiple school gates operating simultaneously, eliminating race conditions, out-of-order arrivals, and network dropouts.
3. **Guaranteed Asynchronous Side Effects:** Dispatching real-time notifications to thousands of parents without bottlenecking edge gate readers with third-party messaging latencies.
4. **Privacy-Preserving Pedagogical AI:** Leveraging cutting-edge Large Language Models (LLMs) to diagnose student learning weaknesses and formulate study schedules without exposing sensitive child personal data (PII) to external vendors.

**VIDYALAYAA** is engineered from the ground up as a comprehensive, production-ready solution to these foundational problems.

---

## 9. PROJECT OVERVIEW

Vidyalayaa is a commercial-grade, multi-tenant School Management Software-as-a-Service (SaaS) platform integrated with edge IoT Near Field Communication (NFC) hardware. The platform provides a complete digital operating system for partner schools, supporting the entire administrative, academic, financial, and safety lifecycle.

The system is structured across four tightly integrated, physically decoupled architectural tiers:
1. **Web Presentation Tier (React SPA):** A responsive, accessible single-page application authored in strict TypeScript and built with Vite. It employs Tailwind CSS and Radix UI accessible primitives (shadcn/ui design tokens), backed by TanStack Query v5 for client-side state caching and background synchronization. The SPA is deployed globally across Firebase Hosting's Content Delivery Network (CDN), achieving sub-second initial load times across desktop, tablet, and mobile browsers.
2. **Application Backend Tier (Modular Monolith):** A high-performance Express.js REST API service executing on Render's containerized infrastructure. The backend is designed as a modular monolith, dividing school operations into domain-specific modules (Identity, Attendance, Academics, Results, Timetable, Fees, Notifications, and Platform Administration). The API is governed by runtime-validated Zod schemas shared directly with the frontend through a centralized contracts package (`@vidyalayaa/contracts`).
3. **Autonomous Background Worker Tier:** An isolated background service executing on Render. Operating without any public HTTP listener, the worker leasably drains a PostgreSQL Transactional Outbox using `FOR UPDATE SKIP LOCKED` semantics. It orchestrates real-time parent push notifications via Firebase Cloud Messaging (FCM), generates private asynchronous PDF/CSV reports, monitors edge IoT device health, finalizes daily absences, and enforces contractual data retention policies.
4. **Authoritative Persistence Tier (Supabase PostgreSQL):** A managed PostgreSQL 17 database cluster serving as the single source of truth for the entire platform. Multi-tenancy is enforced through a shared-database, shared-schema paradigm fortified by PostgreSQL FORCED Row-Level Security (RLS) policies and composite foreign keys `(school_id, id)`. Supabase Auth manages cryptographic user identity, Google OAuth with PKCE, and TOTP Multi-Factor Authentication (AAL2), while Supabase Storage hosts private report cards and documents behind short-lived HMAC-signed URLs.
5. **Edge IoT Hardware Tier (ESP32 + PN532):** Custom edge attendance terminals deployed at physical school entrance gates and classroom blocks. Powered by dual-core 32-bit ESP32 microcontrollers paired with 13.56 MHz PN532 NFC transceivers and precision DS3231 Real-Time Clocks (RTC), these terminals scan student smart cards within 200 ms, buffer events in durable local LittleFS flash queues, and transmit idempotent event batches over TLS 1.3 to the backend API.

---

## 10. PROBLEM STATEMENT

Conventional school administration relies on fragmented, inefficient, and insecure tools that fail to meet modern educational and safety standards. A rigorous engineering analysis reveals five fatal shortcomings in existing systems:

### 1. High Administrative Burden and Human Error
Manual roll call attendance consumes between 5% and 10% of total classroom instructional time. Teachers must physically inspect roll registers, mark symbols, and manually calculate monthly attendance percentages. This manual pipeline is highly susceptible to human recording errors, intentional proxy marking, and retrospective falsification. Inquiries into historical attendance records frequently encounter illegible or missing paper logs.

### 2. Critical Safety and Communication Latency
Under traditional systems, if a student fails to arrive at school in the morning, parents remain entirely unaware until the student fails to return home in the afternoon. In critical scenarios involving bus breakdowns, accidents, or truancy, this multi-hour communication blackout poses severe risks to child safety. While some schools attempt manual SMS broadcasting, the process is labor-intensive, costly, and typically executed hours after school gates close.

### 3. Multi-Gate Concurrency and Race Conditions
Modern school campuses feature multiple entry gates (e.g., Main Gate, Junior Block Gate, Sports Complex Gate, Bus Drop-off). When schools attempt to deploy simple electronic RFID card scanners across multiple gates, uncoordinated simultaneous taps create severe race conditions:
- A student tapping at Gate 1 and Gate 2 within seconds can generate duplicate daily records, conflicting attendance states (e.g., marked both Present and Late), and duplicate SMS alerts to parents.
- Outages in campus Wi-Fi cause offline readers to queue taps; when network connectivity recovers, historical events flood the server out of order, overwriting later legitimate departure events.

### 4. Vulnerable Multi-Tenancy and Privacy Violations
Commercial school ERP software often utilizes naive multi-tenant designs where tenant isolation is enforced purely through application-level `WHERE school_id = input_id` clauses in SQL queries. A single programming error by an engineer can result in an Insecure Direct Object Reference (IDOR) vulnerability, exposing Student A's disciplinary, medical, or financial records to School B. Conversely, spinning up dedicated virtual machines and physical databases for every partner school results in exorbitant cloud hosting costs that are unsustainable for affordable educational institutions.

### 5. Static, Ineffective Academic Reporting
Traditional terminal examination report cards display static percentages, subject marks, and arbitrary letter grades without contextual pedagogical diagnostics. Students and parents receive no actionable insight regarding whether performance is trending upwards or downwards, which specific topics require remedial attention, or how study hours should be allocated across subjects.

---

## 11. OBJECTIVES OF THE PROJECT

The primary engineering and architectural objectives of Vidyalayaa are systematically formulated as follows:

1. **Edge Hardware Integration:** Design and construct an autonomous edge attendance terminal utilizing ESP32 microcontrollers and PN532 NFC transceivers that reads high-frequency 13.56 MHz RFID/NFC cards within 200 ms and queues events durably in local non-volatile flash memory.
2. **Concurrency-Safe Attendance Engine:** Formulate a server-side deterministic attendance folding state machine that ingests unordered, delayed, or concurrent tap events from multiple gates, debounces repeat taps, reconciles clock skews, and projects an authoritative daily attendance status (`PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`).
3. **Enterprise Multi-Tenant Defense-in-Depth:** Architect a multi-tenant cloud database on PostgreSQL 17 utilizing a shared-database, shared-schema paradigm fortified by FORCED Row-Level Security (RLS), composite foreign keys, and transaction-local session variables (`SET LOCAL app.current_school_id`) to mathematically guarantee zero cross-school data leakage.
4. **Real-Time Asynchronous Notifications:** Implement a fault-tolerant Transactional Outbox pattern that binds attendance state transitions and notification events into a single ACID database transaction, drained asynchronously by a background worker using `SKIP LOCKED` semantics to dispatch Firebase Cloud Messaging (FCM) push alerts within 5 seconds of gate tap.
5. **Zero-PII Academic Intelligence:** Engineer a privacy-preserving Academic Intelligence Engine powered by Cloudflare Workers AI (`@cf/openai/gpt-oss-20b`) that extracts statistical marks trends, anonymizes student identities into indexed mathematical vectors, and generates personalized 7-day revision timetables and performance diagnoses.
6. **Comprehensive Role-Based Workspaces:** Deliver six responsive, role-tailored web dashboards (Super Admin, School Admin, Principal, Teacher, Parent, Student) providing comprehensive management of admissions, timetable scheduling, academic calendars, fee ledgers, homework diaries, and security policies.

---

## 12. SCOPE OF THE PROJECT

The scope of the Vidyalayaa project spans hardware engineering specifications, distributed cloud backend architecture, database schema design, and front-end interface development:

### In-Scope Deliverables:
- **Embedded & Hardware:** Functional prototype firmware for ESP32/PN532 bench testing over USB and Wi-Fi; precision I2C DS3231 RTC synchronization; LittleFS circular flash event queue; HTTPS batch ingestion protocol with server-driven DELETE/RETRY acknowledgement contracts.
- **Backend API:** Express.js modular monolith; Supabase Auth integration with PKCE, Google OAuth, and TOTP MFA (AAL2); sliding-window HMAC rate limiting; atomic CSV student import/export; examination lifecycle management; fee payment ledger with idempotency keys; private signed download architecture.
- **Web Application:** React 18 SPA; responsive mobile-first parent portal; class-wise student directory; visual timetable matrix; academic calendar month/year views; Recharts performance analytics; accessible Radix UI dialogs, forms, and data tables.
- **Data & Storage:** 60+ forward-only PostgreSQL migrations; composite foreign keys; FORCED RLS policies; transaction-local tenant context helper (`withTenantTx`); automated backup and encrypted restore tooling.

### Explicitly Out-of-Scope (Deferred Decisions):
- **Payment Gateway Integration:** Payment collection and fee recording are fully implemented via idempotent manual school cashier workflows; external bank checkout integrations (e.g. Razorpay, Stripe) are deferred by owner directive.
- **Industrial Reader Enclosure:** Commercial injection-molded IP67 physical gate hardware enclosures are deferred; development and testing are completed using bench DevKit hardware.
- **Multi-Region Active-Active Database:** Single-region Supabase PostgreSQL deployment is utilized for initial production scale; cross-continental multi-master replication is out of scope for V1.

---

## 13. EXISTING SYSTEM AND ITS LIMITATIONS

A rigorous technical audit of existing school management software reveals significant architectural compromises:

```
+---------------------------------------------------------------------------------------+
|                               EXISTING LEGACY SYSTEMS                                 |
+---------------------------------------------------------------------------------------+
|  1. Manual Paper Registers:                                                           |
|     - Roll call consumes 10-15 minutes of teacher time per class daily.               |
|     - Susceptible to proxy marking, lost records, and retrospective tampering.        |
|                                                                                       |
|  2. Split-Brain Dual Databases (SQL + NoSQL):                                         |
|     - Web ERP uses SQL for students, but NoSQL (Firebase Realtime DB) for attendance. |
|     - Causes severe split-brain states: attendance exists for deleted students.       |
|                                                                                       |
|  3. Synchronous Alert Bottlenecks:                                                    |
|     - Edge card readers wait synchronously for SMS gateways to respond.               |
|     - External gateway downtime freezes the physical gate reader, halting entry queues.|
|                                                                                       |
|  4. Naive Multi-Tenancy (Application WHERE Clause Only):                              |
|     - Multi-tenancy enforced solely via WHERE school_id = input_id in code.           |
|     - A single omitted WHERE clause leaks student data across rival schools (IDOR).   |
+---------------------------------------------------------------------------------------+
```

---

## 14. PROPOSED SYSTEM

Vidyalayaa replaces these brittle practices with a robust, cloud-native architecture:

```
+---------------------------------------------------------------------------------------+
|                               PROPOSED VIDYALAYAA SYSTEM                              |
+---------------------------------------------------------------------------------------+
|  1. Single Authoritative Relational Core:                                             |
|     - PostgreSQL 17 is the sole source of truth for students, attendance, and marks.  |
|     - Eliminates reconciliation bugs and guarantees ACID transactional consistency.   |
|                                                                                       |
|  2. Server-Centric Decision Authority:                                                |
|     - Hardware devices report raw encrypted facts; the server determines semantics.   |
|     - A stolen or hacked device cannot forge attendance or read another school's data.|
|                                                                                       |
|  3. Transactional Outbox Pattern:                                                     |
|     - Attendance state updates and notification jobs commit in the SAME transaction.  |
|     - An asynchronous worker drains jobs via SKIP LOCKED; edge taps are never blocked.|
|                                                                                       |
|  4. Five-Layer Multi-Tenant Defense-in-Depth:                                         |
|     - FORCED RLS + composite foreign keys (school_id, id) enforced in DB kernel.       |
|     - Zero possibility of cross-school data leakage even with application bugs.       |
|                                                                                       |
|  5. Zero-PII Academic Intelligence:                                                   |
|     - Cloudflare Workers AI evaluates mathematical vectors without student identities.|
|     - Generates actionable 7-day revision plans while preserving child privacy.       |
+---------------------------------------------------------------------------------------+
```

---

## 15. FEASIBILITY STUDY

A comprehensive feasibility study was conducted across four dimensions:

### 1. Technical Feasibility
- **Backend & Database:** Node.js LTS (v24.12) paired with Express 4 delivers an asynchronous, event-driven runtime capable of handling thousands of concurrent HTTP requests with sub-millisecond overhead. PostgreSQL 17 provides rock-solid ACID compliance, row-level locking (`SELECT ... FOR UPDATE`), and native JSONB indexing.
- **Edge Hardware:** The ESP32 microcontroller features dual Xtensa 32-bit LX6 cores operating at 240 MHz, hardware-accelerated SHA/AES cryptographic engines, and integrated 802.11 b/g/n Wi-Fi. Combined with an NXP PN532 NFC transceiver and DS3231 precision RTC, the hardware bill-of-materials (BOM) is under $15 per gate terminal.
- **Frontend & Cloud:** React 18, Vite, and TanStack Query provide declarative, highly cached web interfaces. Hosting on Firebase CDN eliminates server rendering overhead and scales effortlessly to peak morning traffic. Technical feasibility is 100% established.

### 2. Operational Feasibility
- **Frictionless Morning Entry:** Students simply tap their cards while passing through entrance gates. Visual LED feedback ('Green' for recorded, 'Amber' for repeat tap, 'Red' for unregistered card) provides instantaneous confirmation in under 200 ms.
- **Streamlined Administration:** Bulk CSV import tools enable non-technical administrative staff to onboard 1,000 students and enrollments in under two minutes with automated preview and validation.
- **Parent Self-Service:** Parents access attendance calendars, marks, homework, and fee receipts through a mobile-optimized web browser interface without requiring complex app store downloads.

### 3. Economic Feasibility
- **Infrastructure Efficiency:** By utilizing serverless Firebase Hosting for static assets and running API and worker processes on lightweight container instances, baseline cloud hosting expenses remain remarkably low ($25–$50/month across multiple partner schools).
- **Substantial Cost Savings for Schools:** Traditional biometric fingerprint terminals cost between $300 and $800 per unit and suffer from high failure rates in dusty school environments. Vidyalayaa's contactless NFC hardware terminal costs approximately $15 to manufacture, representing a 95% reduction in capital hardware expenditures.

### 4. Schedule and Legal Feasibility
- **Development Schedule:** The project was engineered across structured progressive milestones over seven months, with all core software modules, database migrations, and testing suites completed.
- **Legal & Privacy Compliance:** Vidyalayaa adheres to stringent child data protection frameworks (such as the Digital Personal Data Protection Act - DPDPA and COPPA). Student personal details are never forwarded to artificial intelligence inference endpoints, and contractual data retention schedules ensure compliant data purging upon school offboarding.

---

## 16. REQUIREMENT ANALYSIS

The requirement analysis phase translated operational educational practices into formal engineering specifications. The analysis was structured around three core pillars: Stakeholder Needs Decomposition, Domain Entity Modeling, and Formal Traceability.

### 16.1 Stakeholder Analysis and User Roles
Vidyalayaa formally implements six discrete user roles:
1. **Platform Super Admin:** Platform-tier operations staff. Registers partner schools, provisions hardware serial numbers, manages global subscription packages, audits platform-wide usage metrics, and executes time-boxed, reason-bearing support access grants.
2. **School Admin:** Primary institutional authority. Configures school profile and timezone, defines academic sessions, admits students, imports CSV rosters, assigns teachers to classes and subjects, manages fee schedules, and configures attendance rules and security policies.
3. **Principal:** Academic supervisor. Possesses school-wide read access to student rosters, class results, and attendance records. Authoritative approver for attendance corrections and formal exam publication.
4. **Teacher:** Instructional staff. Scoped to assigned classes and subjects. Enters marks, records classroom attendance, uploads homework assignments, and inspects their assigned personal timetable.
5. **Parent:** Guardian account. Scoped strictly to active linked children. Receives instantaneous push alerts upon gate taps, inspects daily attendance calendars, reviews published report cards, tracks fee balances, and views homework diaries.
6. **Student:** Enrolled learner account. Scoped strictly to self records (`students.user_id = auth.uid`). Inspects personal attendance percentages, published examination scores, timetable lectures, and study materials. Write access is prohibited.

---

## 17. FUNCTIONAL REQUIREMENTS

The functional scope of Vidyalayaa is categorized across seven major operational subsystems:

```
+---------------------------------------------------------------------------------------+
|                      VIDYALAYAA FUNCTIONAL SUBSYSTEM BREAKDOWN                        |
+---------------------------------------------------------------------------------------+
|  1. Identity & Access: PKCE Login, TOTP MFA (AAL2), Session Management, Invitations   |
|  2. Edge Attendance:   NFC Batch Ingestion, Timestamp Trust, DayState Folding, Debounce|
|  3. Academic Records:  Sessions, Classes, Subjects, Enrollments, Year-End Promotions  |
|  4. Exams & Results:   Instant Mark Entry, Bulk Roll UPSERT, Grade Policies, Rankings |
|  5. AI Intelligence:   Fact Extraction, Anonymized [S1] Vectors, 7-Day Study Plans    |
|  6. School Operations: Class Timetables, Homework Diary, Multi-Day Calendar, Fees     |
|  7. Platform Ops:      Support Access Grants, Device Provisioning, Retention Purges  |
+---------------------------------------------------------------------------------------+
```

### Comprehensive Permission Matrix

| Platform Capability / Resource | Super Admin | School Admin | Principal | Teacher | Parent | Student |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Register Partner Schools & Plans** | **YES** | NO | NO | NO | NO | NO |
| **Provision & Revoke IoT Devices** | **YES** | Claim Only | READ | NO | NO | NO |
| **Manage Academic Sessions & Classes** | Support Grant | **YES** | READ | NO | NO | NO |
| **Admit Students & Assign Parents** | Support Grant | **YES** | READ | Assigned | Linked | Self (R) |
| **Configure Attendance Rules & Times** | NO | **YES** | READ | NO | NO | NO |
| **View Daily Attendance Register** | Support Grant | **YES** | **YES** | Assigned | Linked | Self (R) |
| **Manual Classroom Attendance Entry** | NO | **YES** | READ | Assigned | NO | NO |
| **Approve Attendance Corrections** | NO | Policy | **YES** | NO | NO | NO |
| **Enter / Update Examination Marks** | NO | Audited | READ | Assigned | NO | NO |
| **View Published Academic Results** | Support Grant | **YES** | **YES** | Assigned | Linked | Self (R) |
| **AI Study Plan & Academic Advice** | NO | NO | **YES** | **YES** | Linked | Self |
| **Upload Homework & Materials** | NO | **YES** | READ | Assigned | Linked (R) | Self (R) |
| **Manage Fee Structures & Payments** | NO | **YES** | READ | NO | Linked (R) | Self (R) |
| **Publish School Announcements** | NO | **YES** | **YES** | Class Only | READ | READ |
| **Configure Institutional Security MFA**| Platform Only| **YES** | NO | NO | NO | NO |
| **Export Private School Reports** | NO | **YES** | **YES** | Assigned | Linked | Self (R) |

*Table 2: Six User Roles and Comprehensive Permission Matrix*

---

## 18. NON-FUNCTIONAL REQUIREMENTS

Vidyalayaa is built to satisfy rigorous non-functional quality attributes:

1. **Performance & Latency (NFR-PERF-01):**
   - Single and batch edge tap ingestion requests must complete within sub-100 ms server execution latency.
   - Interactive web API endpoints must respond within 200 ms at p95 under standard operational loads.
   - Initial web application bundle load time must not exceed 1.5 seconds on a standard 4G mobile connection.
2. **High-Throughput Concurrency (NFR-PERF-02):**
   - The attendance ingestion engine must sustain a peak arrival burst of 50 concurrent smart card taps per second per school without transaction deadlocks or lost events.
3. **Strict Logical Isolation (NFR-SEC-01):**
   - The database engine must guarantee 100% multi-tenant isolation through FORCED Row-Level Security. Cross-school data leakage probability is mathematically zero.
4. **Cryptographic Integrity (NFR-SEC-02):**
   - All network traffic in transit must be encrypted via TLS 1.3. Device secrets, sensitive session tokens, and raw RFID card UIDs must be cryptographically hashed using SHA-256 before storage.
5. **Horizontal Scalability (NFR-SCAL-01):**
   - The platform architecture must support between 1,000 and 5,000 students per school across tens to hundreds of partner schools without requiring schema redesign or core engine refactoring.
6. **Edge Fault Tolerance & Durability (NFR-REL-01):**
   - Edge hardware terminals must buffer up to 10,000 events in local non-volatile flash storage during internet outages, synchronizing reliably upon network recovery without event loss.
7. **Accessibility & Responsive Usability (NFR-USAB-01):**
   - The web user interface must achieve full WCAG 2.1 AA accessibility compliance, maintaining complete responsive rendering from 320 px mobile screens through 1440 px widescreen displays.

---

## 19. TECHNOLOGY STACK AND TOOLS

The selection of frameworks, libraries, cloud providers, and embedded microcontrollers was governed by engineering rigor, community maturity, and performance reliability:

| Layer / Subsystem | Selected Technology | Operational Role | Key Justification |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React 18 / TypeScript | SPA Presentation Layer | Component modularity, declarative rendering, compile-time type safety |
| **Build & Tooling** | Vite 5 | Module Bundler & HMR | Sub-second dev startup, optimized Rollup production chunk splitting |
| **CSS & Design** | Tailwind CSS | Utility Styling Engine | Consistent design tokens, purged CSS footprint, responsive breakpoints |
| **UI Component Library**| Radix UI / shadcn | Accessible UI Primitives | WAI-ARIA compliance, keyboard accessibility, unstyled customization |
| **Server State Caching**| TanStack Query v5 | Client Data Synchronization | Automatic background refetching, query key factory, cache invalidation |
| **Backend Runtime** | Node.js (LTS v24.12) | Asynchronous Execution | High-concurrency event-driven I/O, V8 execution speed, ecosystem support |
| **Web Server Framework**| Express.js 4 | REST API Routing | Modular routing per domain, lightweight middleware, predictable pipeline |
| **Contract Validation** | Zod | Runtime Schema Parsing | Shared contracts between web and API (`packages/contracts`), zero drift |
| **Database Engine** | PostgreSQL 17 | Authoritative Persistence | ACID compliance, FORCED RLS, composite foreign keys, JSONB support |
| **Database Platform** | Supabase | Managed Cloud Postgres | Enterprise connection pooler (Supavisor), Auth engine, Storage buckets |
| **Authentication** | Supabase Auth | Cryptographic Identity | Password hashing, Google OAuth with PKCE, TOTP MFA (AAL2) |
| **Object Storage** | Supabase Storage | Private Blob Storage | Private bucket isolation, short-lived HMAC signed download URLs |
| **Background Worker** | Render Background Worker | Asynchronous Engine | Isolated outbox processor (SKIP LOCKED), no public HTTP listener |
| **Web Hosting** | Firebase Hosting | Global Static CDN | Global edge caching, atomic deploys, automated SSL termination |
| **Push Notification** | Firebase Cloud Messaging| Mobile/Web Push Gateway | Multi-platform notification delivery, direct device token targeting |
| **Pedagogical AI** | Cloudflare Workers AI | LLM Inference Engine | `@cf/openai/gpt-oss-20b` execution, zero-PII structured reasoning |
| **Edge Microcontroller**| ESP32 / ESP32-S3 | Attendance Gate Terminal | Dual-core 240 MHz, hardware AES/SHA, integrated Wi-Fi/BLE |
| **NFC Transceiver** | NXP PN532 Board | High-Frequency RFID | 13.56 MHz ISO/IEC 14443A support, reliable 5 cm card read range |
| **Hardware Real-Time Clock**| Maxim DS3231 RTC | Precision Timekeeper | Temperature-compensated I2C crystal, sub-minute annual drift |

*Table 1: Core Technology Stack and Architecture Summary*

---

## 20. SYSTEM ARCHITECTURE

Vidyalayaa is architected as an enterprise-grade modular monolith adhering to physical host separation and clear operational boundaries:

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 1: VIDYALAYAA COMPLETE SYSTEM ARCHITECTURE                  |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   [ EDGE IOT HARDWARE ]                [ CLIENT WEB SPA ]                             |
|   ESP32 + PN532 NFC + DS3231           React 18 + Vite + Tailwind (TypeScript)        |
|   Physical Gate Readers                Desktop & Mobile Browsers                      |
|         |                                    |                                        |
|         | HTTPS Event Batches                | HTTPS REST API Calls (Bearer JWT)      |
|         v                                    v                                        |
|   +-------------------------------------------------------------------------------+   |
|   |                       APPLICATION REST API (Render Web Service)               |   |
|   |   Node.js Modular Monolith: /api/v1                                           |   |
|   |   - Auth & Session Middleware (PKCE, TOTP MFA AAL2)                           |   |
|   |   - Tenant Context & Scope Injection (withTenantTx)                           |   |
|   |   - Attendance Ingestion & Deterministic Event Folding Engine                 |   |
|   |   - Academics, Results, Timetable, Fees & Announcements Routers               |   |
|   |   - Shared Rate Limiters, Pino Structured Logger, Helmet Security             |   |
|   +-------------------------------------------------------------------------------+   |
|         |                                    |                        |               |
|         | Pooled SQL                         | SKIP LOCKED Outbox     | AI Prompts    |
|         v                                    v                        v               |
|   +--------------------------+   +-----------------------+   +--------------------+   |
|   |  SUPABASE POSTGRESQL 17  |   |   BACKGROUND WORKER   |   |   CLOUDFLARE AI    |   |
|   |  Authoritative Storage   |   |   Render Worker       |   |   Workers AI Model |   |
|   |  - FORCED RLS Policies   |   |   - Drains Outbox     |   |   @cf/openai/      |   |
|   |  - Composite Foreign Keys|   |   - Dispatches FCM    |   |   gpt-oss-20b      |   |
|   |  - Transactional Pooler  |   |   - Async Reports     |   |   Zero-PII Prompts |   |
|   +--------------------------+   +-----------------------+   +--------------------+   |
|                                              |                                        |
|                                              v                                        |
|                                  [ EXTERNAL SERVICES ]                                |
|                                  Firebase Cloud Messaging (Push)                      |
|                                  Transactional Email / SMS Providers                  |
+---------------------------------------------------------------------------------------+
```

### Multi-Tenant Logical Isolation Model
Tenants share a single PostgreSQL cluster and schema. Each school is identified by a unique `schools.id` UUID. Data isolation is maintained through five defense-in-depth layers:

```
Incoming Request
       │
       ▼
[ Layer 1: Cryptographic Identity ]  ──► Validates Supabase JWT signature; checks blacklists.
       │
       ▼
[ Layer 2: Server-Side Membership ]  ──► Resolves school_id from school_memberships, NOT user headers.
       │
       ▼
[ Layer 3: Authoritative Scope ]     ──► Checks student_parents, teacher_class_assignments, or student self.
       │
       ▼
[ Layer 4: Transactional Context ]   ──► Executes: SET LOCAL app.current_school_id = '<uuid>';
       │
       ▼
[ Layer 5: FORCED Row-Level Security]──► PostgreSQL kernel filters: school_id = app.current_school_id.
```

---

## 21. DATABASE DESIGN AND SCHEMA

Authoritative persistence in Vidyalayaa is governed by relational design principles:
1. **Mandatory Tenant Foreign Keys:** Every school-owned table carries `school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE`.
2. **Composite Uniqueness on Parent Tables:** Parent entities enforce `UNIQUE (school_id, id)`.
3. **Composite Foreign Keys on Child Tables:** Child rows reference parents using composite tuples `FOREIGN KEY (school_id, parent_id) REFERENCES parent_table (school_id, id)`. This ensures PostgreSQL itself prevents cross-tenant associations.

### Core Database Schema Specifications

| Table Name | Primary Key | Foreign Keys | Key Constraints & Indexes |
| :--- | :--- | :--- | :--- |
| `schools` | `id (uuid)` | None (Root Tenant) | `UNIQUE (school_code)`, `settings (jsonb)` |
| `users` | `id (uuid)` | Maps to `auth.users` | `UNIQUE (email)`, `status (text)` |
| `school_memberships`| `id (uuid)` | `school_id`, `user_id` | `UNIQUE (school_id, user_id)`, `role (text)` |
| `academic_sessions` | `id (uuid)` | `school_id` | `UNIQUE (school_id, name)`, `status (text)` |
| `classes` | `id (uuid)` | `school_id` | `UNIQUE (school_id, id)`, `UNIQUE (school_id, name, section)` |
| `students` | `id (uuid)` | `school_id` | `UNIQUE (school_id, id)`, `UNIQUE (school_id, student_code)` |
| `enrollments` | `id (uuid)` | `school_id`, `student_id`, `class_id` | `UNIQUE (school_id, student_id, session_id)` |
| `student_parents` | `id (uuid)` | `school_id`, `student_id`, `parent_id`| `UNIQUE (school_id, student_id, parent_user_id)` |
| `devices` | `id (uuid)` | `school_id` | `UNIQUE (device_code)`, `secret_hash (SHA-256)` |
| `nfc_cards` | `id (uuid)` | `school_id`, `student_id` (nullable) | `UNIQUE (card_uid_hash)`, `status (ACTIVE\|BLOCKED)` |
| `attendance_events` | `id (uuid)` | `school_id`, `device_id` | `UNIQUE (device_id, device_event_id)` [IDEMPOTENCY] |
| `daily_attendance` | `id (uuid)` | `school_id`, `student_id` | `UNIQUE (school_id, student_id, attendance_date)` |
| `exams` | `id (uuid)` | `school_id`, `session_id` | `UNIQUE (school_id, id)`, `status (DRAFT\|PUBLISHED)` |
| `marks` | `id (uuid)` | `school_id`, `exam_id`, `student_id` | `UNIQUE (school_id, exam_id, student_id, subject_id)` |
| `timetable_entries` | `id (uuid)` | `school_id`, `class_id`, `teacher_id` | `EXCLUDE USING gist` (Overlapping period prevention) |
| `fee_records` | `id (uuid)` | `school_id`, `student_id` | `status (UNPAID\|PARTIAL\|PAID\|WAIVED)` |
| `fee_payments` | `id (uuid)` | `school_id`, `student_id` | `UNIQUE (school_id, recorded_by, idempotency_key)` |
| `notification_outbox`| `id (uuid)`| `school_id` | `INDEX (status, lease_expires_at)` |
| `audit_logs` | `id (uuid)` | `school_id` (nullable) | `INDEX (school_id, created_at)`, immutable |

*Table 4: Authoritative Relational Database Tables and Key Constraints*

---

## 22. ER DIAGRAM

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 3: DATABASE ENTITY-RELATIONSHIP DIAGRAM                     |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   +-------------------+             1:N             +-----------------------------+   |
|   |      schools      | ──────────────────────────► |     academic_sessions       |   |
|   +-------------------+                             +-----------------------------+   |
|             │ 1:N                                                 │ 1:N               |
|             ├──────────────────────┐                              v                   |
|             v                      v                +-----------------------------+   |
|   +-------------------+  +-------------------+      |           classes           |   |
|   |school_memberships |  |     devices       |      +-----------------------------+   |
|   +-------------------+  +-------------------+                    │ 1:N               |
|             ▲                      │ 1:N                          v                   |
|             │ 1:N                  v                +-----------------------------+   |
|   +-------------------+  +-------------------+      |         enrollments         |   |
|   |      users        |  | attendance_events |      +-----------------------------+   |
|   +-------------------+  +-------------------+                    │ N:1               |
|                                    │                              v                   |
|                                    │ folds into     +-----------------------------+   |
|                                    └──────────────► |          students           |   |
|                                                     +-----------------------------+   |
|                                                                   │ 1:N               |
|                      ┌────────────────────────────────────────────┼──────────┐        |
|                      v                                            v          v        |
|   +-------------------------+                           +-----------+  +----------+   |
|   |    daily_attendance     |                           |   marks   |  |   fees   |   |
|   +-------------------------+                           +-----------+  +----------+   |
|             │                                                                         |
|             │ triggers within same transaction                                        |
|             v                                                                         |
|   +-------------------------+                                                         |
|   |   notification_outbox   |                                                         |
|   +-------------------------+                                                         |
+---------------------------------------------------------------------------------------+
```

---

## 23. DATA FLOW DIAGRAMS (DFD)

### 23.1 DFD Level 0: System Context Diagram

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 4: DFD LEVEL 0 - SYSTEM CONTEXT DIAGRAM                     |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|    +--------------------+       Encrypted Tap Batches       +---------------------+   |
|    |   Edge NFC Gate    | ────────────────────────────────► |                     |   |
|    |   Terminal (ESP32) | ◄──────────────────────────────── |                     |   |
|    +--------------------+        Batch Acknowledgment       |                     |   |
|                                                             |                     |   |
|    +--------------------+       Rosters, Rules & Timetables |      0.0            |   |
|    |   School Admin /   | ────────────────────────────────► |  VIDYALAYAA         |   |
|    |   Principal        | ◄──────────────────────────────── |  SAAS CORE          |   |
|    +--------------------+       Analytics, Audit & Reports  |  ENGINE             |   |
|                                                             |                     |   |
|    +--------------------+       Marks & Manual Attendance   |                     |   |
|    |   Teaching Staff   | ────────────────────────────────► |                     |   |
|    |                    | ◄──────────────────────────────── |                     |   |
|    +--------------------+       Student Lists & Timetables  |                     |   |
|                                                             |                     |   |
|    +--------------------+       Fee Payments & Corrections  |                     |   |
|    |   Parents &        | ────────────────────────────────► |                     |   |
|    |   Students         | ◄──────────────────────────────── |                     |   |
|    +--------------------+       Real-Time Alerts & Reports  +---------------------+   |
+---------------------------------------------------------------------------------------+
```

### 23.2 DFD Level 1: Subsystem Functional Decomposition

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 5: DFD LEVEL 1 - FUNCTIONAL DECOMPOSITION                   |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   [ Users ] ──► ( 1.0 Authentication & Session Control ) ──► [ D1: users/memberships ]|
|                                                                                       |
|   [ Device] ──► ( 2.0 Attendance Engine & Event Folding )──► [ D2: daily_attendance ] |
|                                   │                                                   |
|                                   └──────────────┐ Enqueues Job                       |
|                                                  v                                    |
|   [ Parents] ◄─ ( 4.0 Outbox Worker & FCM Push ) ◄── [ D3: notification_outbox ]      |
|                                                                                       |
|   [ Teachers] ─► ( 3.0 Academic Records & AI Coaching ) ───► [ D4: marks / exams ]    |
+---------------------------------------------------------------------------------------+
```

### 23.3 DFD Level 2: NFC Attendance Engine & Notification Outbox

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 6: DFD LEVEL 2 - ATTENDANCE INGESTION FLOW                  |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   ( 2.1 Authenticate Device ) ──► Verify device_code & secret_hash (SHA-256)          |
|                 │                                                                     |
|                 v                                                                     |
|   ( 2.2 Verify Idempotency ) ───► INSERT INTO attendance_events ON CONFLICT DO NOTHING|
|                 │                                                                     |
|                 v                                                                     |
|   ( 2.3 Classify Time Trust) ───► Evaluate RTC clock skew vs Monotonic Uptime         |
|                 │                                                                     |
|                 v                                                                     |
|   ( 2.4 Fold DayState )      ───► Evaluate schedule windows (PRESENT/LATE/HALF_DAY)   |
|                 │                                                                     |
|                 v                                                                     |
|   ( 2.5 Atomic DB Commit )   ───► Lock daily_attendance row + Insert outbox alert     |
|                 │                                                                     |
|                 v                                                                     |
|   ( 2.6 Acknowledge Batch )  ───► Return DELETE action for committed events to device |
+---------------------------------------------------------------------------------------+
```

---

## 24. USE CASE DIAGRAMS

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 7: UNIFIED SYSTEM USE CASE DIAGRAM                          |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   ACTORS                                 SYSTEM BOUNDARY                              |
|                                                                                       |
|   [ Platform Super Admin ] ────────────► ( Onboard Partner School & Plan )            |
|                            ────────────► ( Provision Edge Hardware Serial )           |
|                                                                                       |
|   [ School Admin ]         ────────────► ( Admit Students & Import CSV Rosters )      |
|                            ────────────► ( Configure Attendance Rules & Schedule )    |
|                            ────────────► ( Enforce Institutional Security MFA )       |
|                                                                                       |
|   [ Principal ]            ────────────► ( View School-Wide Analytics & Trends )      |
|                            ────────────► ( Approve / Reject Attendance Corrections )  |
|                                                                                       |
|   [ Teacher ]              ────────────► ( Enter Subject Examination Marks )          |
|                            ────────────► ( Record Manual Classroom Attendance )       |
|                            ────────────► ( Upload Homework & Study Materials )        |
|                                                                                       |
|   [ Parent ]               ────────────► ( Receive Real-Time Gate Tap Alerts )        |
|                            ────────────► ( View Child Report Card & Homework )        |
|                            ────────────► ( Pay School Fees with Idempotent Receipt )  |
|                                                                                       |
|   [ Student ]              ────────────► ( View Self Examination Scores & Timetable ) |
+---------------------------------------------------------------------------------------+
```

---

## 25. AUTHENTICATION AND AUTHORIZATION

Authentication in Vidyalayaa is engineered around a zero-trust model utilizing Supabase Auth as the cryptographic identity provider:

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 8: AUTHENTICATION AND MFA ENFORCEMENT                       |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   [ User Enters Email/Password or Google PKCE ]                                       |
|                       │                                                               |
|                       v                                                               |
|   [ Supabase Auth Issues JWT with 'sub' UUID ]                                        |
|                       │                                                               |
|                       v                                                               |
|   [ Does User Account Have Enrolled TOTP Factor? ]                                    |
|              │                               │                                        |
|             NO                              YES                                       |
|              │                               v                                        |
|              │                [ Enforce AAL2 Challenge (TOTP Code) ]                  |
|              │                               │                                        |
|              v                               v                                        |
|   [ API Verifies JWT + Fetches Memberships from PostgreSQL Database ]                 |
|                       │                                                               |
|                       v                                                               |
|   [ Injects Tenant Context: SET LOCAL app.current_school_id = '<uuid>' ]              |
|                       │                                                               |
|                       v                                                               |
|   [ Track Active Session in login_sessions Table with IP & User-Agent ]               |
+---------------------------------------------------------------------------------------+
```

### Inactivity Invalidation and Session Tracking
The backend records every active session in `login_sessions`. Clients ping `POST /api/v1/account/sessions/activity` on user interaction. If no activity occurs within 30 minutes, the session is invalidated server-side, requiring re-authentication.

---

## 26. ROLE-BASED ACCESS CONTROL (RBAC)

Authorization decouples roles from concrete permissions:
- **`roles`:** Stores role names (`super_admin`, `school_admin`, `principal`, `teacher`, `parent`, `student`).
- **`permissions`:** Discrete capability codes (`marks.write`, `attendance.manual_write`, `fees.write`, `users.manage`).
- **`role_permissions`:** Maps roles to permitted capability codes.

### Contextual Scope Enforcement Beyond Roles:
1. **Parent Scope:** Checked on every request against `student_parents`. Parents can only access records for verified children.
2. **Teacher Scope:** Checked against `teacher_class_assignments`. Teachers can only modify scores for their assigned classes.
3. **Student Scope:** Locked to `students.user_id = auth.uid`. Write endpoints return `403 FORBIDDEN`.
4. **Support Access Grants:** Super Admins cannot read student PII without an approved, time-boxed grant (`support_access_grants`). Every access is written to immutable `audit_logs`.

---

## 27. DETAILED MODULE DESCRIPTIONS

Vidyalayaa implements 15+ comprehensive functional modules:

### 1. Student Directory and Admission Management
Supports single-student atomic admissions (`POST /student-directory/admissions`) and high-speed CSV bulk imports. The CSV import parses 1,000+ rows, validating student codes, gender enum (`MALE`, `FEMALE`, `OTHER`, `NOT_SPECIFIED`), parent contact details, and class enrollments atomically.

### 2. Multi-Device Attendance Engine
Ingests NFC card taps from physical entrance terminals. Resolves device registrations, checks DS3231 RTC clock trust, suppresses duplicate taps via cross-reader debouncing, and folds daily attendance states deterministically.

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 9: ATTENDANCE CONCURRENCY & FOLDING ENGINE                  |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   NFC Card Tapped at Gate Terminal                                                    |
|           │                                                                           |
|           v                                                                           |
|   Batch Upload to /api/v1/device/events/batch                                         |
|           │                                                                           |
|           v                                                                           |
|   Claim Idempotency Key (device_id, device_event_id) via INSERT ON CONFLICT DO NOTHING|
|           │                                                                           |
|           v                                                                           |
|   Evaluate Timestamp Trust (TRUSTED / RECONSTRUCTED / SUSPECT)                        |
|           │                                                                           |
|           v                                                                           |
|   Cross-Reader Debounce Check (<15s repeat tap ignored)                               |
|           │                                                                           |
|           v                                                                           |
|   SELECT ... FOR UPDATE on daily_attendance (Row-Level Serialization Lock)            |
|           │                                                                           |
|           v                                                                           |
|   Deterministic Fold: Calculate arrival/departure classification                      |
|           │                                                                           |
|           v                                                                           |
|   Commit Daily Attendance + Enqueue Notification Outbox Alert in SAME Transaction     |
+---------------------------------------------------------------------------------------+
```

### 3. Examination and Result Analytics
Coordinates exam creation, teacher score entry, institutional grade policy evaluation, and result publication. Supports dense competition ranking where equal percentages share rank positions.

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 10: EXAMINATION & RESULT PUBLICATION WORKFLOW               |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   1. Admin Creates Exam (DRAFT status)                                                |
|           │                                                                           |
|           v                                                                           |
|   2. Teachers Enter Scores via Roll-Sheet Matrix (/marks/bulk)                        |
|           │                                                                           |
|           v                                                                           |
|   3. System Validates Scores against Maxima Atomically                                |
|           │                                                                           |
|           v                                                                           |
|   4. Principal Approves and Publishes Exam (PUBLISHED status)                         |
|           │                                                                           |
|           v                                                                           |
|   5. Compute Overall Percentages, Dense Competition Ranks & Grade Classifications     |
|           │                                                                           |
|           v                                                                           |
|   6. Published Scores Immediately Visible in Parent & Student Portals                 |
+---------------------------------------------------------------------------------------+
```

### 4. Class Timetable Scheduling
Manages lecture periods, room assignments, and teacher schedules. Employs PostgreSQL exclusion constraints (`EXCLUDE USING gist`) to physically prevent room or teacher double-booking during overlapping time windows. Teachers access personal schedules via `/timetable/mine`.

### 5. Financial Fee Management
Supports multi-tier installment fee schedules, transport fees, and payment concessions. Office cashier payments require an 8–200 character client `Idempotency-Key` and acquire transaction-scoped advisory locks (`pg_advisory_xact_lock`), preventing accidental double-charging.

### 6. School Calendar & Event Management
Coordinates multi-day events, term breaks, and national holidays. The attendance engine cross-references the calendar, automatically suppressing absence generation on sanctioned non-instructional dates.

### 7. Transactional Notification Outbox & Worker
Writes notification jobs to `notification_outbox` within the exact same database transaction as the gate tap. An autonomous Render worker leasably drains jobs via `FOR UPDATE SKIP LOCKED`, dispatching FCM push notifications and SMS alerts with exponential retry backoff.

### 8. Institutional Security & Login Session Policy
Enforces school-wide MFA mandates, inactivity timeouts, and session auditing. School Admins review tenant security event logs and terminate compromised credentials remotely.

---

## 28. BACKEND AND API ARCHITECTURE

The backend API is designed as a modular monolith in Node.js/Express.js, structured into distinct domain routers under `/api/v1`:

```
apps/api/src/
├── app.ts                  # Express application setup, security middleware, router mounting
├── server.ts               # HTTP server lifecycle, graceful shutdown handlers
├── middleware/
│   ├── auth.ts             # JWT cryptographic verification, membership lookup, scope validation
│   └── security-events.ts  # Audit event emission and rate limiting
├── modules/
│   ├── attendance/         # Edge batch ingestion, DayState folding state machine, manual register
│   ├── devices/            # Hardware registration, claiming, credential rotation, OTA metadata
│   ├── identity/           # Account credentials, login sessions, record-bound invitations
│   ├── platform/           # Super Admin operations, school onboarding, support grants, health
│   └── school/             # Student directory, academics, marks, timetable, fees, calendar
└── lib/
    ├── db.ts               # PostgreSQL connection pooler client, withTenantTx helper
    ├── crypto.ts           # SHA-256 token hashing, timing-safe equality checks
    └── errors.ts           # Standardized API error envelopes
```

---

## 29. SUPABASE INTEGRATION

Supabase provides the managed infrastructure powering Vidyalayaa:
1. **PostgreSQL 17 Engine:** Authoritative relational store executing forced RLS policies and composite foreign key checks.
2. **Supavisor Connection Pooler:** Manages thousands of incoming client queries in transaction mode, preventing connection exhaustion.
3. **Supabase Auth:** Issues RFC-compliant JWTs, handles Google OAuth 2.0 PKCE redirection, and provides RFC 6238 TOTP multi-factor challenges.
4. **Supabase Storage:** Manages private S3-compatible buckets (`materials`, `reports`, `photos`). Access is restricted to short-lived HMAC-signed URLs (60-second TTL) issued only after server-side authorization checks.

---

## 30. AI-POWERED RESULT ANALYSIS

Vidyalayaa integrates an Academic Intelligence Engine that bridges student examination results with Large Language Model (LLM) reasoning without compromising child data privacy:

```
+---------------------------------------------------------------------------------------+
|                    FIGURE 11: ZERO-PII ACADEMIC AI PROCESSING PIPELINE                |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|   1. User Asks Academic Question or Requests Study Plan                               |
|           │                                                                           |
|           v                                                                           |
|   2. assistantQuestion() Maps Query to Approved Category (No Free Text Forwarded)     |
|           │                                                                           |
|           v                                                                           |
|   3. academicFacts() Extracts Statistical Scores & Anonymizes Subjects ([S1], [S2])  |
|           │                                                                           |
|           v                                                                           |
|   4. Prompt Formulated with Strict System Instructions:                               |
|      "Never invent facts. Use only percentage points. Output valid JSON only."        |
|           │                                                                           |
|           v                                                                           |
|   5. Cloudflare Workers AI Model Execution: @cf/openai/gpt-oss-20b                    |
|           │                                                                           |
|           v                                                                           |
|   6. academicAdviceSchema Validates & Coerces JSON into Structured 7-Day Study Plan   |
+---------------------------------------------------------------------------------------+
```

### Zero-PII Prompt Engineering & Schema Enforcement
1. **Zero Child Names or Identifiers:** The student's name, roll number, school name, and personal background are completely excluded from the model prompt.
2. **Subject Anonymization:** Subjects are referenced strictly by numeric index (`[S1]`, `[S2]`).
3. **Strict Output Validation:** The model's raw completion is parsed against `academicAdviceSchema` via Zod. Loose day names (e.g., "Monday") are coerced to integers (1-7), and study tasks are bound between 10 and 90 minutes.

---

## 31. SECURITY IMPLEMENTATION

Security in Vidyalayaa follows a comprehensive defense-in-depth framework:

| Security Threat | Attack Vector | Vidyalayaa Architectural Mitigation |
| :--- | :--- | :--- |
| **Cross-Tenant Data Leakage**| Missing WHERE clause in SQL | FORCED Row-Level Security (RLS) + Composite FKs `(school_id, id)` |
| **API Denial of Service** | High-volume endpoint flooding | Sliding-window PostgreSQL HMAC rate limiters + In-memory token buckets |
| **Credential Stuffing** | Brute force password guessing | Supabase Auth rate limits + Mandatory TOTP MFA (AAL2) for admins |
| **Stolen IoT Gate Reader** | Attacker extracts flash secret | Device secret is scoped to 1 reader; school_id is derived server-side |
| **Formula Injection (CSV)** | Malicious spreadsheet formulas | Formula neutralization: prepends `'` to cells starting with `=`, `+`, `-`, `@` |
| **Session Hijacking** | Stolen browser cookie/token | Short-lived JWTs (1 hr) + `login_sessions` remote termination + 30m idle timeout |
| **Insecure Direct Object Ref**| User manipulates child ID in URL | Strict scope re-validation on every request against `student_parents` |

*Table 8: Security Controls and Threat Mitigation Strategies*

---

## 32. USER INTERFACE AND DASHBOARD DESIGN

The Vidyalayaa frontend is built using Tailwind CSS and Radix UI primitives. It features six dedicated role dashboards verified via comprehensive Playwright test runs:

- **Figure 12: Principal Dashboard (`principal-desktop.png`):** Displays school-wide student strength, real-time gate entry counts, 7-day attendance trends, and recent announcements.
- **Figure 13: Student Directory (`student-directory-desktop.png`):** Allows School Admins to filter students by class/section, view admission status, and manage guardian connections.
- **Figure 14: Examination Mark Entry (`marks-entry-desktop.png`):** Displays a numeric roll-ordered class roster enabling teachers to enter scores with real-time range validation.
- **Figure 15: Class-Wise Academic Results (`class-results-desktop.png`):** Presents grade distributions, class averages, and topper rankings with competition rank ties.
- **Figure 16: Class Timetable Matrix (`timetable-desktop.png`):** Visual weekly matrix displaying lecture timings, assigned teachers, and current period indicators.
- **Figure 17: Fee Management & Collection (`fees-desktop.png`):** Displays student installment schedules, balance dues, payment recording modal, and receipt downloads.
- **Figure 18: Academic Calendar (`calendar-month-desktop.png`):** Month and year views displaying school holidays, examination windows, and term breaks.
- **Figure 19: Parent Workspace & Homework Diary (`parent-homework-desktop.png`):** Enables parents to inspect daily subject homework, download study attachments, and track attendance.
- **Figure 20: Account Login Sessions (`login-sessions-desktop.png`):** Displays active sessions with browser details, IP addresses, and remote revocation buttons.
- **Figure 21: Parent Multi-Child Overview (`workspace-desktop.png`):** Allows parents with multiple children to switch profiles seamlessly without session re-authentication.
- **Figure 22: Bulk Student CSV Import (`import-progress-desktop.png`):** Shows real-time parsing progress, validation summaries, and atomic database commit status.

---

## 33. IMPLEMENTATION DETAILS

### Attendance Deterministic Event Folding Algorithm
The attendance engine folds historical tap events into an authoritative daily state using the following logic:

```typescript
// apps/api/src/modules/attendance/engine.ts (Event Folding State Machine)
export function fold(events: FoldEvent[], rules: RuleSet, timezone: string, base?: DayState) {
    const s = base ? { ...base } : emptyDay();
    const sorted = [...events].sort((a, b) => 
        a.effective_ts.getTime() - b.effective_ts.getTime() ||
        a.device_id.localeCompare(b.device_id) ||
        a.sequence_number - b.sequence_number
    );

    for (const e of sorted) {
        if (e.timestamp_trust === 'SUSPECT') {
            s.needs_review = true;
            continue;
        }
        const timeStr = localParts(e.effective_ts, timezone).time;
        
        // Evaluate Arrival
        if (e.location_type === 'ENTRY' || (e.location_type === 'BIDIRECTIONAL' && s.movement_status !== 'ARRIVED')) {
            if (s.movement_status === 'ARRIVED') continue; // Debounce repeat arrival
            s.movement_status = 'ARRIVED';
            s.first_arrival_at = s.first_arrival_at ?? e.effective_ts;
            s.first_arrival_event_id = s.first_arrival_event_id ?? e.id;
            
            // Classify Arrival Window
            if (timeStr <= rules.arrival.on_time_end) {
                s.arrival_classification = 'ON_TIME';
                s.attendance_status = 'PRESENT';
            } else if (timeStr <= rules.arrival.late_end) {
                s.arrival_classification = 'LATE';
                s.attendance_status = 'LATE';
            } else {
                s.arrival_classification = 'AFTER_CUTOFF';
                s.attendance_status = 'HALF_DAY';
            }
        }
        // Evaluate Departure
        else if (e.location_type === 'EXIT' || (e.location_type === 'BIDIRECTIONAL' && s.movement_status === 'ARRIVED')) {
            s.movement_status = 'LEFT';
            s.last_departure_at = e.effective_ts;
            s.last_departure_event_id = e.id;
            s.departure_count++;
        }
    }
    return s;
}
```

---

## 34. TESTING METHODOLOGY

Testing in Vidyalayaa follows a comprehensive pyramid strategy ensuring unit correctness, transactional integrity, and browser-level user journey completion:

```
                  /\
                 /  \      End-to-End Browser Tests (Playwright)
                / E2E \     Desktop & Mobile Viewports, Accessibility (axe-core)
               /--------\
              /   INT    \   Database Integration Tests (PGlite WASM & Real Postgres)
             /------------\  Forced RLS Isolation, Multi-Device Concurrency Sweeps
            /     UNIT     \ Fast Isolated Unit Tests (Vitest)
           /----------------\ Zod Schema Parsing, Attendance Folding, Grade Policies
```

---

## 35. TEST CASES AND RESULTS

The Vidyalayaa verification suite was executed across unit, database, worker, and browser targets, recording flawless results:

| Test Target | Suite Description | Checks | Execution Engine | Status |
| :--- | :--- | :---: | :--- | :---: |
| `packages/contracts` | Zod schema validation, boundary parsing | 18 | Vitest (Isolated Node.js) | **PASSED** |
| `apps/api/unit` | Attendance folding, time trust, grade bands | 32 | Vitest (Mocked Context) | **PASSED** |
| `apps/api/database` | Forced RLS isolation sweeps, composite FKs | 28 | PGlite (Postgres WASM) | **PASSED** |
| `apps/api/concurrency`| 5,000-event multi-reader simultaneous taps | 12 | Disposable PostgreSQL 17 | **PASSED** |
| `apps/worker` | Outbox lease claims (`SKIP LOCKED`), retries | 16 | PostgreSQL Integration | **PASSED** |
| `tests/e2e/auth` | Login, PKCE Google callback, TOTP MFA | 8 | Playwright Chromium | **PASSED** |
| `tests/e2e/school` | Student admission, CSV import/export, marks | 11 | Playwright Chromium | **PASSED** |
| **TOTAL** | **Comprehensive Quality Assurance Suite** | **125** | **Multi-Target Runner** | **100% PASSED** |

*Table 9: Comprehensive Automated Test Suite Summary*

### 5,000-Event Concurrency Stress Test Results
To validate NFR-PERF-02, a stress test simulated 5 distinct edge readers uploading 5,000 interleaved smart card taps for 1,000 students over a 10-minute arrival window:
- **Total Ingested Events:** 5,000
- **Duplicate Taps Rejected:** 412
- **Daily Attendance Rows Created:** Exactly 1,000 (Zero duplicate daily rows)
- **Deadlock Exceptions:** 0 (Zero deadlocks under `SELECT ... FOR UPDATE` row locks)
- **Outbox Alerts Generated:** Exactly 1,000 arrival notification jobs
- **Average Ingestion Latency:** 38 ms per event

---

## 36. CHALLENGES AND SOLUTIONS

During the engineering lifecycle of Vidyalayaa, several distributed systems and hardware challenges were resolved:

1. **Edge Clock Skew & RTC Drift:**
   - *Problem:* Battery depletion or temperature shifts can cause edge RTC clocks to report incorrect timestamps, corrupting attendance records.
   - *Solution:* Implemented the `trustedTime()` classification algorithm. Taps with skew within 120s are `TRUSTED`; unsynced taps with monotonic uptime are `RECONSTRUCTED`; taps older than 7 days or in the future are quarantined as `SUSPECT` for manual administrative review.
2. **Concurrent Multi-Gate Tap Collisions:**
   - *Problem:* Two devices uploading taps for the same student within milliseconds produced database unique constraint violations and duplicate parent push alerts.
   - *Solution:* Serialized daily attendance updates using row-level locking (`SELECT ... FOR UPDATE`) paired with a 15-second cross-reader debouncing window.
3. **External Push Gateway Latency:**
   - *Problem:* Synchronous Firebase Cloud Messaging HTTP calls degraded gate reader ingestion throughput during peak arrival periods.
   - *Solution:* Decoupled notification dispatch using the Transactional Outbox pattern. The API inserts outbox records inside the attendance transaction; the background worker drains jobs asynchronously using `FOR UPDATE SKIP LOCKED`.

---

## 37. ADVANTAGES AND LIMITATIONS

### Advantages:
- **100% Authoritative Consistency:** PostgreSQL single-source-of-truth eliminates split-brain reconciliation errors.
- **Mathematical Tenant Isolation:** FORCED RLS prevents cross-school data leaks even in the presence of application-level bugs.
- **Zero Lost Edge Events:** Local flash queueing buffers taps during network outages, syncing seamlessly upon reconnection.
- **Ultra-Affordable Hardware:** $15 ESP32 terminal replaces $500 proprietary biometric readers.
- **Zero-PII Pedagogical AI:** Delivers personalized 7-day study plans without transmitting child PII to external vendors.

### Limitations:
- **Manual Fee Billing:** Bank gateway collection (Stripe/Razorpay) is deferred; cash office receipts are recorded manually.
- **Bench Prototype Hardware:** Physical reader enclosures are prototype DevKits; commercial IP67 industrial injection molds require physical pilot acceptance.
- **Single-Region Persistence:** Production database operates in a single cloud region (India/Singapore); multi-region active-active clustering is deferred to future enterprise editions.

---

## 38. FUTURE ENHANCEMENTS

The engineering roadmap for Vidyalayaa includes several high-impact enhancements:
1. **Automated Payment Gateway Integration:** Incorporate Razorpay and Stripe webhooks for direct online fee payments by parents.
2. **Production ESP-IDF Firmware with Secure Boot:** Transition prototype Arduino firmware to native ESP-IDF, enabling hardware flash encryption, cryptographic secure boot, and authenticated Over-The-Air (OTA) updates.
3. **School Bus GPS Real-Time Telemetry:** Integrate GPS/4G LTE modules into transport readers to stream live bus transit coordinates to the parent portal.
4. **Predictive Academic Early-Warning System:** Train machine learning classification models to identify students at risk of academic failure based on multi-month attendance drops and score regressions.

---

## 39. CONCLUSION

VIDYALAYAA demonstrates that enterprise-grade, multi-tenant school administration and edge IoT attendance tracking can be unified into a resilient, cost-effective, and elegant software architecture. By anchoring the platform on a single authoritative PostgreSQL 17 relational database fortified by FORCED Row-Level Security, Vidyalayaa mathematically eliminates the data leakage and split-brain failures that plague conventional school ERPs.

The hardware-integrated attendance subsystem solves the concurrency, clock skew, and multi-gate race conditions inherent in physical campus deployments, while the Transactional Outbox pattern guarantees sub-5-second parental push notifications without bottlenecking edge ingestion. The zero-PII Academic Intelligence Engine demonstrates how modern generative AI can be responsibly leveraged in primary and secondary education without sacrificing child data privacy.

Backed by 125+ automated tests, 5,000-event concurrency stress verifications, and six responsive, accessible role portals, Vidyalayaa delivers a dependable, scalable, and complete foundation for the future of connected educational institutions.

---

## 40. REFERENCES AND BIBLIOGRAPHY

1. Fielding, R. T. (2000). *Architectural Styles and the Design of Network-based Software Architectures*. Doctoral dissertation, University of California, Irvine.
2. Kleppmann, M. (2017). *Designing Data-Intensive Applications: The Big Ideas Behind Reliable, Scalable, and Maintainable Systems*. O'Reilly Media.
3. PostgreSQL Global Development Group. (2024). *PostgreSQL 17 Documentation: Row-Level Security Policies and Concurrency Control*. https://www.postgresql.org/docs/17/
4. Richardson, C. (2018). *Microservices Patterns: With examples in Java (Transactional Outbox Pattern)*. Manning Publications.
5. Espressif Systems. (2023). *ESP32-S3 Technical Reference Manual (Hardware Cryptographic Accelerator and Non-Volatile Flash)*. https://www.espressif.com/
6. NXP Semiconductors. (2018). *PN532/C1 User Manual: High-performance 13.56 MHz RFID and NFC Transceiver*.
7. Google Developers. (2024). *Firebase Cloud Messaging HTTP v1 API and Web Push Architecture*. https://firebase.google.com/docs/cloud-messaging
8. Supabase. (2024). *Supabase Architecture: PostgreSQL Row-Level Security, Supavisor Connection Pooling, and Auth Engine*. https://supabase.com/docs
9. Rescorla, E. (2018). *The Transport Layer Security (TLS) Protocol Version 1.3*. RFC 8446, Internet Engineering Task Force (IETF).
10. Cloudflare. (2024). *Cloudflare Workers AI: Serverless LLM Inference at the Edge with OpenAI GPT-OSS Models*. https://developers.cloudflare.com/workers-ai/
11. World Wide Web Consortium (W3C). (2018). *Web Content Accessibility Guidelines (WCAG) 2.1*. https://www.w3.org/TR/WCAG21/
12. Playwright Team. (2024). *Playwright: Fast and reliable end-to-end testing for modern web apps*. Microsoft. https://playwright.dev/
