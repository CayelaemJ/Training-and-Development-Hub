package za.co.cabosolutions.learninghub

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.mutableStateOf
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextClearance
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeAndroidHomeTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun defaultBuildShowsSecureSignInAndHidesTestCredentials() {
        compose.onNodeWithText("CABO").assertIsDisplayed()
        compose.onNodeWithText("Sign in securely").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Isolated test account").fetchSemanticsNodes().size)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidAdmissionsTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun admissionsWorkspaceExplainsOfficialHandoffAndDoesNotPretendToSubmit() {
        compose.setContent {
            MaterialTheme {
                NativeAdmissionsScreen(api = NativeApi(compose.activity), close = {})
            }
        }
        compose.onNodeWithText("CABO Apply").assertIsDisplayed()
        compose.onNodeWithText("CABO does not submit applications to universities or verify decisions.", substring = true).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Institution directory").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("My application tracker").performScrollTo().assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Create private draft").fetchSemanticsNodes().size)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidLearningPassportTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun selfReportedEvidenceIsClearlySeparatedFromVerifiedQualifications() {
        compose.setContent {
            MaterialTheme {
                NativeLifelongPassportSection(api = NativeApi(compose.activity))
            }
        }
        compose.onNodeWithText("My Learning Passport").assertIsDisplayed()
        compose.onNodeWithText("not verified certificates", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Learning preferences").assertIsDisplayed()
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidQuizTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun answersAreRequiredAndSubmissionIsOneShot() {
        val answers = mutableStateOf<List<Int?>>(listOf(null, null))
        val submitted = mutableStateOf(false)
        var submitCount = 0
        val quiz = PracticeQuiz(
            id = 27,
            title = "Fractions",
            questions = listOf(
                QuizQuestion("Which fraction is one half?", listOf("Option A: one half", "Option B: one third")),
                QuizQuestion("Which fraction is one quarter?", listOf("Option C: one quarter", "Option D: three quarters"))
            )
        )
        compose.setContent {
            MaterialTheme {
                NativeQuizScreen(
                    summary = QuizSummary(27, "Fractions", 2, null),
                    quiz = quiz,
                    answers = answers.value,
                    attempt = null,
                    busy = false,
                    submitted = submitted.value,
                    message = null,
                    uncertain = false,
                    recover = {},
                    answer = { question, option ->
                        answers.value = answers.value.toMutableList().also { it[question] = option }
                    },
                    submit = { submitCount++; submitted.value = true },
                    close = {}
                )
            }
        }

        compose.onNodeWithText("Submit answers").assertIsNotEnabled()
        compose.onNodeWithText("Option A: one half").performClick()
        compose.onNodeWithText("Option C: one quarter").performClick()
        compose.onNodeWithText("Submit answers").assertIsEnabled().performClick()
        compose.waitForIdle()

        assertEquals(1, submitCount)
        assertEquals(0, compose.onAllNodesWithText("Submit answers").fetchSemanticsNodes().size)
        assertEquals(0, compose.onAllNodesWithText("Your results").fetchSemanticsNodes().size)
        compose.onNodeWithText("Practice results come from CABO, not this device.").assertIsDisplayed()
    }

    @Test
    fun uncertainSubmissionOffersStatusLookup() {
        var recoveryCount = 0
        compose.setContent {
            MaterialTheme {
                NativeQuizScreen(
                    summary = QuizSummary(27, "Fractions", 2, null),
                    quiz = null,
                    answers = emptyList(),
                    attempt = null,
                    busy = false,
                    submitted = true,
                    message = "Submission status uncertain.",
                    uncertain = true,
                    recover = { recoveryCount++ },
                    answer = { _, _ -> },
                    submit = {},
                    close = {}
                )
            }
        }

        compose.onNodeWithText("Submission status uncertain.").assertIsDisplayed()
        compose.onNodeWithText("Check submission status").performClick()
        assertEquals(1, recoveryCount)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidSupportTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun teacherCanReviewRequestAndReplyOnlyAfterWritingText() {
        val reply = mutableStateOf("")
        var sendCount = 0
        var triageCount = 0
        val summary = SupportTicketSummary(organizationId = 3, id = 18,
            concept = "Fractions", status = "open", version = 1, updatedAt = "")
        val ticket = SupportTicket(summary, "How do I add unlike fractions?",
            "I added the denominators.", listOf(
                SupportTicketEvent("created", "Learner requested educational support", "")
            ))
        compose.setContent {
            MaterialTheme {
                NativeSupportTicketScreen(
                    ticket = ticket,
                    canManageSupport = true,
                    reply = reply.value,
                    onReply = { reply.value = it },
                    triageReason = "Reviewed by the assigned educator.",
                    onTriageReason = {},
                    guidance = null,
                    busy = false,
                    message = null,
                    requestGuidance = {},
                    useGuidance = {},
                    sendReply = { sendCount++ },
                    triage = { triageCount++ },
                    assign = {},
                    schedulePractice = { _, _ -> },
                    close = {},
                    transition = { status, _ -> if (status == "triaged") triageCount++ }
                )
            }
        }

        compose.onNodeWithText("Fractions").assertIsDisplayed()
        compose.onNodeWithText("How do I add unlike fractions?").assertIsDisplayed()
        compose.onNodeWithText("Send reply").assertIsNotEnabled()
        compose.onNodeWithText("Why is this changing?").performScrollTo().performTextInput("Reviewed by the assigned educator.")
        compose.onNodeWithText("Mark as triaged").performScrollTo().assertIsEnabled().performClick()
        compose.onNodeWithText("Write a response").performScrollTo().performTextInput("Find a common denominator first.")
        compose.onNodeWithText("Send reply").performScrollTo().assertIsEnabled().performClick()

        assertEquals(1, triageCount)
        assertEquals(1, sendCount)
    }

    @Test
    fun generatedGuidanceIsClearlyMarkedForReviewAndRequiresExplicitUse() {
        val reply = mutableStateOf("")
        var useCount = 0
        compose.setContent {
            MaterialTheme {
                NativeSupportTicketScreen(
                    ticket = SupportTicket(
                        SupportTicketSummary(3, 18, "Fractions", "triaged", 2, ""),
                        "How do I add unlike fractions?", "I added the denominators.", emptyList()
                    ),
                    canManageSupport = true,
                    reply = reply.value,
                    onReply = { reply.value = it },
                    triageReason = "",
                    onTriageReason = {},
                    guidance = SupportGuidanceDraft(
                        "Find a common denominator before you add the fractions.",
                        listOf("What number appears in both times tables?"),
                        listOf("Try one similar example."), "ai_draft"
                    ),
                    busy = false,
                    message = "Review this draft.",
                    requestGuidance = {},
                    useGuidance = { useCount++ },
                    sendReply = {},
                    triage = {},
                    assign = {},
                    schedulePractice = { _, _ -> },
                    close = {}
                )
            }
        }

        compose.onNodeWithText("Suggested draft · AI, review required").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Review and edit any suggested text before sending.").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Add draft to reply").performScrollTo().performClick()
        assertEquals(1, useCount)
    }

    @Test
    fun learnerCanRecordWhetherSupportHelped() {
        var feedback = ""
        val ticket = SupportTicket(
            SupportTicketSummary(3, 18, "Fractions", "awaiting_learner", 2, "", reviewAt = "2026-11-02T09:00:00Z"),
            "How do I add unlike fractions?", "I added the denominators.",
            listOf(SupportTicketEvent("reply", "Find a common denominator first.", "Today"))
        )
        compose.setContent {
            MaterialTheme {
                NativeSupportTicketScreen(
                    ticket = ticket,
                    canManageSupport = false,
                    reply = "",
                    onReply = {},
                    triageReason = "",
                    onTriageReason = {},
                    guidance = null,
                    busy = false,
                    message = null,
                    requestGuidance = {},
                    useGuidance = {},
                    sendReply = {},
                    triage = {},
                    assign = {},
                    schedulePractice = { _, _ -> },
                    close = {},
                    isLearnerOwner = true,
                    submitFeedback = { feedback = it }
                )
            }
        }

        compose.onNodeWithText("I understood the help").performScrollTo().performClick()
        assertEquals("helpful", feedback)
    }

    @Test
    fun educatorCanChoosePublishedResultsAndSaveSupportOutcome() {
        var recorded: Triple<Int, Int, String>? = null
        val ticket = SupportTicket(
            SupportTicketSummary(3, 19, "Fractions", "follow_up_required", 4, ""),
            "How do I add unlike fractions?", "I added the denominators.", emptyList(),
            publishedResults = listOf(
                SupportPublishedResult(101, "Baseline checkpoint", 4.0, 10.0, "2026-01-10"),
                SupportPublishedResult(102, "Follow-up checkpoint", 8.0, 10.0, "2026-02-10")
            )
        )
        compose.setContent {
            MaterialTheme {
                NativeSupportTicketScreen(
                    ticket = ticket,
                    canManageSupport = true,
                    reply = "",
                    onReply = {},
                    triageReason = "",
                    onTriageReason = {},
                    guidance = null,
                    busy = false,
                    message = null,
                    requestGuidance = {},
                    useGuidance = {},
                    sendReply = {},
                    triage = {},
                    assign = {},
                    schedulePractice = { _, _ -> },
                    close = {},
                    recordOutcome = { before, after, reason -> recorded = Triple(before, after, reason) }
                )
            }
        }

        compose.onNodeWithText("Initial published result").performScrollTo().performClick()
        compose.onNodeWithText("Baseline checkpoint · 4.0/10.0").performClick()
        compose.onNodeWithText("Follow-up published result").performScrollTo().performClick()
        compose.onNodeWithText("Follow-up checkpoint · 8.0/10.0").performClick()
        compose.onNodeWithText("Why are these results comparable?").performScrollTo()
            .performTextInput("Both assessments cover adding unlike fractions.")
        compose.onNodeWithText("Record comparable evidence").performScrollTo().assertIsEnabled().performClick()

        assertEquals(101, recorded?.first)
        assertEquals(102, recorded?.second)
        assertEquals("Both assessments cover adding unlike fractions.", recorded?.third)
    }

    @Test
    fun learnerCanCreateSyntheticDemoSupportRequest() {
        var submitted: List<String>? = null
        compose.setContent {
            MaterialTheme {
                NativeDemoSupportRequestScreen(
                    busy = false,
                    message = null,
                    submit = { concept, question, attempted -> submitted = listOf(concept, question, attempted) },
                    close = {}
                )
            }
        }
        compose.onNodeWithText("Send demo request").assertIsNotEnabled()
        compose.onNodeWithText("What do you need help with?").performScrollTo()
            .performTextInput("How can I add one third and one quarter?")
        compose.onNodeWithText("What have you tried?").performScrollTo()
            .performTextInput("I added the top and bottom numbers.")
        compose.onNodeWithText("Send demo request").performScrollTo().assertIsEnabled().performClick()
        assertEquals("Adding unlike fractions", submitted?.get(0))
        assertEquals("How can I add one third and one quarter?", submitted?.get(1))
        assertEquals("I added the top and bottom numbers.", submitted?.get(2))
    }

    @Test
    fun demoSwitchesRolesAndOpensSyntheticTeacherQueue() {
        val role = mutableStateOf("learner")
        val data = mutableStateOf(NativeDemoData.forRole("learner"))
        var openedTicket: SupportTicketSummary? = null
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "CABO demo · sample data only",
                    busy = false,
                    data = data.value,
                    signIn = {}, refresh = {}, demoEnabled = true, demoActive = true,
                    demoRole = role.value, startDemo = {},
                    setDemoRole = { selected ->
                        role.value = selected
                        data.value = NativeDemoData.forRole(selected)
                    },
                    createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { inviteId, accept ->
                        data.value = data.value.copy(guardians = data.value.guardians.map { invite ->
                            if (invite.id == inviteId) invite.copy(status = if (accept) "accepted" else "declined") else invite
                        })
                    },
                    openSupportTicket = { openedTicket = it }, openQuiz = {}, openMaterial = {}, pickMaterial = {}
                )
            }
        }

        compose.onNodeWithText("CABO PREVIEW · sample workspace").assertIsDisplayed()
        compose.onNodeWithText("Learn").performClick()
        assertEquals(0, compose.onAllNodesWithText("Add material from this device").fetchSemanticsNodes().size)
        compose.onNodeWithText("Teacher").performClick()
        compose.onNodeWithText("Support").performClick()
        val roleContent = compose.onNodeWithTag("native-role-content")
        roleContent.performScrollToNode(hasText("Learner support queue"))
        compose.onNodeWithText("Learner support queue").assertIsDisplayed()
        roleContent.performScrollToNode(hasText("Support accountability"))
        compose.onNodeWithText("Support accountability").assertIsDisplayed()
        roleContent.performScrollToNode(hasText("Open requests"))
        compose.onNodeWithText("Open requests").assertIsDisplayed()
        roleContent.performScrollToNode(hasText("Adding unlike fractions"))
        compose.onNodeWithText("Adding unlike fractions").performClick()
        assertEquals(73031, openedTicket?.id)

        compose.onNodeWithText("Parent").performClick()
        compose.onNodeWithText("Family").performClick()
        roleContent.performScrollToNode(hasText("Accept invitation"))
        compose.onNodeWithText("Accept invitation").performClick()
        roleContent.performScrollToNode(hasText("Accepted · school verification pending"))
        compose.onNodeWithText("Accepted · school verification pending").assertIsDisplayed()
        compose.onNodeWithText("Progress").performClick()
        roleContent.performScrollToNode(hasText("School-verified progress"))
        compose.onNodeWithText("School-verified progress").assertIsDisplayed()
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidGuardianReviewTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun schoolGuardianReviewRequiresExplicitEvidenceConfirmation() {
        var decision: Triple<Int, Int, String>? = null
        val data = NativeLearning(
            portal = NativePortal("headmaster", emptyList(), emptyList()),
            materials = emptyList(), quizzes = emptyList(),
            guardianReviewWorkspaces = listOf(GuardianReviewWorkspace(9, listOf(
                GuardianReview(42, "learner-17", "guardian-28", "accepted")
            )))
        )
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "Connected securely to CABO", busy = false, data = data,
                    signIn = {}, refresh = {}, demoEnabled = false, demoActive = false,
                    demoRole = "headmaster", startDemo = {}, setDemoRole = {}, createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { _, _ -> },
                    reviewGuardian = { org, relationship, action -> decision = Triple(org, relationship, action) },
                    openSupportTicket = {}, openQuiz = {}, openMaterial = {}, pickMaterial = {}
                )
            }
        }

        compose.onNodeWithText("Support").performClick()
        compose.onNodeWithText("Confirm legal authority using your school's safeguarding process. CABO does not collect or upload identity documents here.")
            .performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Verify guardian access").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag("guardian-evidence-confirmation").performScrollTo().performClick()
        compose.onNodeWithText("Verify guardian access").performScrollTo().assertIsEnabled().performClick()
        assertEquals(Triple(9, 42, "verified"), decision)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidReportIssuanceTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun schoolReportSubmissionAndReviewActionsEnforceRequiredInputs() {
        var submitted: Triple<Int, String, Int>? = null
        val actions = mutableListOf<Triple<Int, Int, Pair<String, String>>>()
        val data = NativeLearning(
            portal = NativePortal("headmaster", emptyList(), emptyList()),
            materials = emptyList(), quizzes = emptyList(),
            reportIssuanceWorkspaces = listOf(ReportIssuanceWorkspace(9, listOf(
                ReportIssuanceRecord(52, "learner-17", 2026, 1, "submitted", "teacher-1", null, "a".repeat(64), null),
                ReportIssuanceRecord(53, "learner-18", 2025, 2, "issued", "teacher-2", "admin-1", "b".repeat(64), "2026-01-01")
            )))
        )
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "Connected securely to CABO", busy = false, data = data,
                    signIn = {}, refresh = {}, demoEnabled = false, demoActive = false,
                    demoRole = "headmaster", startDemo = {}, setDemoRole = {}, createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { _, _ -> }, reviewGuardian = { _, _, _ -> },
                    submitSchoolReport = { organization, learner, year -> submitted = Triple(organization, learner, year) },
                    decideSchoolReport = { organization, report, action, reason ->
                        actions += Triple(organization, report, action to reason)
                    },
                    openSupportTicket = {}, openQuiz = {}, openMaterial = {}, pickMaterial = {}
                )
            }
        }

        compose.onNodeWithText("Support").performClick()
        compose.onNodeWithText("Submit report for review").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithText("Enrolled learner account ID").performScrollTo().performTextInput("learner-19")
        compose.onNodeWithText("Submit report for review").performScrollTo().assertIsEnabled().performClick()
        compose.onNodeWithTag("native-role-content").performScrollToNode(hasText("Approve"))
        compose.onNodeWithText("Approve").performScrollTo().performClick()
        compose.onNodeWithTag("native-role-content").performScrollToNode(hasText("Revoke"))
        compose.onNodeWithText("Revoke").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag("report-reason-53").performScrollTo().performTextInput("Duplicate record")
        compose.onNodeWithText("Revoke").performScrollTo().assertIsEnabled().performClick()

        assertEquals(9, submitted?.first)
        assertEquals("learner-19", submitted?.second)
        assertEquals(2026, submitted?.third)
        assertEquals(Triple(9, 52, "approve" to ""), actions[0])
        assertEquals(Triple(9, 53, "revoke" to "Duplicate record"), actions[1])
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidIssuedReportTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun learnerCanReadIssuedSnapshotAndRequestIntegrityVerification() {
        var checkedReport: String? = null
        val report = IssuedSchoolReport(31, 7, 2026, "c".repeat(64), IssuedReportSnapshot(
            "Grade 8", 82.5, listOf(GuardianSubject("Mathematics", 82.5, 4)), 94, 47, 50
        ))
        val data = NativeLearning(
            portal = NativePortal("learner", emptyList(), emptyList()),
            materials = emptyList(), quizzes = emptyList(), issuedReports = listOf(report)
        )
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "Connected securely to CABO", busy = false, data = data,
                    signIn = {}, refresh = {}, demoEnabled = false, demoActive = false,
                    demoRole = "learner", startDemo = {}, setDemoRole = {}, createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { _, _ -> }, openSupportTicket = {}, openQuiz = {},
                    openMaterial = {}, pickMaterial = {},
                    verifyIssuedReport = { checkedReport = it.key }
                )
            }
        }
        compose.onNodeWithText("Progress").performClick()
        compose.onNodeWithTag("native-role-content").performScrollToNode(hasText("Published average · 82.5%"))
        compose.onNodeWithText("Published average · 82.5%").assertIsDisplayed()
        compose.onNodeWithText("School-issued pilot record · not a digitally signed or accredited certificate.")
            .performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag("native-role-content").performScrollToNode(hasText("Check report integrity"))
        compose.onNodeWithText("Check report integrity").performClick()
        assertEquals("7:31", checkedReport)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidDemoFlowTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun lessonTitlesOpenTheirOwnSampleContent() {
        val fractions = NativeDemoData.materialPage(73011, 0)
        val reading = NativeDemoData.materialPage(73012, 0)
        assertEquals("Fractions made visual", fractions.title)
        assertEquals("Reading with evidence", reading.title)
        org.junit.Assert.assertTrue(reading.text.contains("evidence in the text"))
        org.junit.Assert.assertEquals(1, reading.nextOffset)
        org.junit.Assert.assertTrue(NativeDemoData.materialPage(73012, 1).text.contains("A strong answer"))
    }

    @Test
    fun learnerTeacherSupportHandoffSharesOnlyTheSyntheticDemoRequest() {
        NativeDemoSession.reset()
        NativeDemoSession.createRequest(
            "Equivalent fractions",
            "How can I find a fraction equal to one third?",
            "I multiplied the top and bottom by different numbers."
        )
        val teacherTicket = NativeDemoData.teacher().staff.single().tickets.single()
        assertEquals("Equivalent fractions", teacherTicket.concept)
        val replied = NativeDemoSession.reply(teacherTicket, "Multiply the numerator and denominator by the same number.")
        assertEquals(2, replied.summary.version)
        assertEquals("reply", replied.history.last().kind)
        assertEquals(true, NativeDemoData.learner().learnerHelp.any { it.contains("Educator reply") })
        NativeDemoSession.reset()
    }

    @Test
    fun parentCanSeeExplicitlySyntheticPreviewAndPendingInvitation() {
        val parent = NativeDemoData.parent()
        assertEquals("parent", parent.portal.role)
        assertEquals(false, parent.parentReports.single().official)
        assertEquals("pending", parent.guardians.single { it.id == 73042 }.status)
        assertEquals(true, NativeDemoData.learner().learnerReports.single().average != null)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidMaterialUploadTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun uploadRequiresATitleAndKeepsOptionalAiReadingOff() {
        val title = mutableStateOf("")
        var uploads = 0
        compose.setContent {
            MaterialTheme {
                NativeMaterialUploadScreen(
                    fileName = "cell-biology.pdf",
                    title = title.value,
                    busy = false,
                    message = null,
                    onTitle = { title.value = it },
                    upload = { uploads++ },
                    close = {}
                )
            }
        }

        compose.onNodeWithText("cell-biology.pdf").assertIsDisplayed()
        compose.onNodeWithText("AI reading stays off. CABO checks the file format before extracting study text.")
            .assertIsDisplayed()
        compose.onNodeWithText("Add to my library").assertIsNotEnabled()
        compose.onNodeWithText("Material title").performTextInput("Cell biology")
        compose.onNodeWithText("Add to my library").assertIsEnabled().performClick()
        assertEquals(1, uploads)
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidSupportDraftTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun learnerCanSaveAndSendAnEnrolledSubjectSupportRequest() {
        var saved: NativeSupportDraft? = null
        var sent: NativeSupportDraft? = null
        compose.setContent {
            MaterialTheme {
                NativeSupportDraftScreen(
                    courses = listOf(SupportCourseOption(3, 8, "Mathematics")),
                    initial = null, busy = false, message = null,
                    save = { saved = it }, submit = { sent = it }, close = {}
                )
            }
        }
        compose.onNodeWithText("Save securely on this device").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithText("Topic").performTextInput("Fractions")
        compose.onNodeWithText("What do you need help with?").performScrollTo()
            .performTextInput("How do I add unlike fractions?")
        compose.onNodeWithText("What have you tried?").performScrollTo()
            .performTextInput("I added the denominators.")
        compose.onNodeWithText("Save securely on this device").performScrollTo().assertIsEnabled().performClick()
        compose.onNodeWithText("Send to my educator").performScrollTo().performClick()
        assertEquals(3, saved?.organizationId)
        assertEquals(8, sent?.courseId)
        assertEquals(saved?.requestKey, sent?.requestKey)
        assertEquals("How do I add unlike fractions?", sent?.question)
    }
}

 
@RunWith(AndroidJUnit4::class)
class NativeAndroidSchoolOperationsTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun learnerCanOpenSchoolNoticesAttendanceAndTimetable() {
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "Connected securely to CABO", busy = false,
                    data = NativeDemoData.learner(), signIn = {}, refresh = {},
                    demoEnabled = true, demoActive = true, demoRole = "learner",
                    startDemo = {}, setDemoRole = {}, createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { _, _ -> }, openSupportTicket = {}, openQuiz = {},
                    openMaterial = {}, pickMaterial = {}
                )
            }
        }
        compose.onNodeWithText("School").performClick()
        val content = compose.onNodeWithTag("native-role-content")
        content.performScrollToNode(hasText("Term 2 learning showcase"))
        compose.onNodeWithText("Cabo Valley Learning Centre").assertIsDisplayed()
        content.performScrollToNode(hasText("My attendance"))
        compose.onNodeWithText("My attendance").assertIsDisplayed()
        content.performScrollToNode(hasText("Day 1 · 08:00–08:45 · Mathematics · Form 2 A · Room 4"))
        compose.onNodeWithText("Day 1 · 08:00–08:45 · Mathematics · Form 2 A · Room 4").performScrollTo().assertIsDisplayed()
    }
}


@RunWith(AndroidJUnit4::class)
class NativeAndroidAssessmentWorkspaceTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun teacherCanOpenDemoQuestionBankAndAssessmentPaper() {
        compose.setContent {
            MaterialTheme {
                NativeHome(
                    status = "Demo workspace", busy = false, data = NativeDemoData.teacher(),
                    signIn = {}, refresh = {}, demoEnabled = true, demoActive = true,
                    demoRole = "teacher", startDemo = {}, setDemoRole = {}, createSupportRequest = {},
                    testLoginAvailable = false, testUsername = "", testPassword = "",
                    onTestUsername = {}, onTestPassword = {}, signInTest = {}, signOut = {},
                    respondToInvite = { _, _ -> }, openSupportTicket = {}, openQuiz = {},
                    openMaterial = {}, pickMaterial = {}
                )
            }
        }
        compose.onNodeWithText("Assessments").performClick()
        val content = compose.onNodeWithTag("native-role-content")
        content.performScrollToNode(hasText("Fractions checkpoint"))
        compose.onNodeWithText("Fractions checkpoint").fetchSemanticsNode()
        content.performScrollToNode(hasText("Calculate 3/4 + 1/8 and show your working."))
        compose.onNodeWithText("Calculate 3/4 + 1/8 and show your working.").fetchSemanticsNode()
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidNotificationPreferenceTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun optInRequiresExplicitAcknowledgementAndOptOutIsDirect() {
        val preference = mutableStateOf(NotificationPreferences(true, true, listOf(
            NotificationPreferenceSchool(7, "Cabo Sample School", listOf(
                NotificationPreferenceChoice("guardian_review_requested", false, true)
            ))
        )))
        val changes = mutableListOf<List<Any>>()
        compose.setContent {
            MaterialTheme {
                NotificationPreferencesCard(preference.value, false) { org, kind, enabled, acknowledged ->
                    changes.add(listOf(org, kind, enabled, acknowledged))
                    preference.value = preference.value.copy(schools = preference.value.schools.map { school ->
                        if (school.id != org) school else school.copy(choices = school.choices.map { choice ->
                            if (choice.kind == kind) choice.copy(enabled = enabled) else choice
                        })
                    })
                }
            }
        }

        compose.onNodeWithTag("notification-preference-guardian_review_requested").performClick()
        compose.onNodeWithText("Confirm").assertIsNotEnabled()
        compose.onNodeWithTag("notification-consent-acknowledgement").performClick()
        compose.onNodeWithText("Confirm").assertIsEnabled().performClick()
        compose.waitForIdle()
        assertEquals(listOf(7, "guardian_review_requested", true, true), changes.first())

        compose.onNodeWithTag("notification-preference-guardian_review_requested").performClick()
        compose.waitForIdle()
        assertEquals(listOf(7, "guardian_review_requested", false, false), changes.last())
    }
}


@RunWith(AndroidJUnit4::class)
class NativeAndroidWrittenExamTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun generatesExamRequiresAnswersAndShowsMarkingResult() {
        val exam = WrittenExam(41, "Fractions written check", "beginner",
            listOf(WrittenExamQuestion("Explain how you would add 1/4 and 1/2.", "short_answer", 5)))
        compose.setContent {
            MaterialTheme {
                NativeWrittenExamScreen(
                    materials = listOf(MaterialSummary(9, "Fractions notes")),
                    exams = emptyList(),
                    generate = { materialId, count, difficulty ->
                        assertEquals(9, materialId)
                        assertEquals(5, count)
                        exam.copy(difficulty = difficulty)
                    },
                    open = { exam },
                    submit = { _, _, answers ->
                        WrittenExamResult(52, 80.0, 4.0, 5.0, 0,
                            listOf(WrittenExamMark(0, 4.0, 5.0, "Good explanation.", false)))
                    },
                    close = {}
                )
            }
        }
        compose.onNodeWithTag("generate-written-exam").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("submit-written-exam").assertIsNotEnabled()
        compose.onNodeWithTag("written-answer-0").performScrollTo()
            .performTextInput("Add the denominators after making them equal.")
        compose.onNodeWithTag("submit-written-exam").performScrollTo()
            .assertIsEnabled().performClick()
        compose.waitUntil(timeoutMillis = 10000) {
            compose.onAllNodesWithText("Result · 80.0% (4.0/5.0 marks)").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Result · 80.0% (4.0/5.0 marks)").fetchSemanticsNode()
        compose.onNodeWithText("Good explanation.").fetchSemanticsNode()
    }


    @Test
    fun assignedExamKeepsAssignmentScopeThroughSubmission() {
        val exam = WrittenExam(731, "Demo fractions check", "beginner",
            listOf(WrittenExamQuestion("Explain one half.", "short_answer", 5)))
        var submittedAssignmentId: Int? = null
        compose.setContent {
            MaterialTheme {
                NativeWrittenExamScreen(
                    materials = emptyList(),
                    exams = emptyList(),
                    assignments = listOf(WrittenExamAssignment(
                        id = 73032, examId = 73031, title = "Demo fractions check",
                        organizationId = 73001, organization = "CABO Demo School",
                        dueAt = "2026-11-10T12:00:00Z"
                    )),
                    generate = { _, _, _ -> error("Assigned exam must not generate a new paper") },
                    open = { exam },
                    openAssignment = { assignmentId ->
                        assertEquals(73032, assignmentId)
                        exam
                    },
                    submit = { examId, assignmentId, answers ->
                        assertEquals(731, examId)
                        assertEquals(73032, assignmentId)
                        assertEquals(1, answers.size)
                        submittedAssignmentId = assignmentId
                        WrittenExamResult(53, 80.0, 4.0, 5.0, 0,
                            listOf(WrittenExamMark(0, 4.0, 5.0, "Good explanation.", false)))
                    },
                    close = {}
                )
            }
        }

        compose.onNodeWithTag("assigned-written-exam-73032").assertIsDisplayed().performClick()
        compose.waitUntil(timeoutMillis = 10000) {
            compose.onAllNodesWithText("Assigned exam · CABO Demo School").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Assigned exam · CABO Demo School").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Due 2026-11-10").performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag("written-answer-0").performScrollTo()
            .performTextInput("One half is two quarters.")
        compose.onNodeWithTag("submit-written-exam").performScrollTo()
            .assertIsEnabled().performClick()
        compose.waitUntil(timeoutMillis = 10000) {
            compose.onAllNodesWithText("Result · 80.0% (4.0/5.0 marks)").fetchSemanticsNodes().isNotEmpty()
        }
        assertEquals(73032, submittedAssignmentId)
    }
}



@RunWith(AndroidJUnit4::class)
class NativeAndroidExamManagementTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun managerCanAssignExamAndRecordScopedMarkReview() {
        val assigned = mutableStateOf("")
        val reviewed = mutableStateOf("")
        val workspace = ExamManagementWorkspace(
            organizationId = 8,
            organizationName = "Cabo Learning School",
            groups = listOf(ManagedExamGroup(21, "Grade 8")),
            assignments = listOf(ManagedExamAssignment(38, 21, 10, null)),
            submissions = listOf(
                ManagedExamSubmission(
                    id = 44, assignmentId = 38, userId = "learner-private-id", attemptId = 50,
                    percentage = 60.0, awardedMarks = 3.0, maxMarks = 5.0,
                    answers = listOf("My answer"), feedback = listOf(
                        WrittenExamMark(0, 3.0, 5.0, "Add supporting detail.", true)
                    )
                )
            )
        )
        compose.setContent {
            MaterialTheme {
                NativeExamManagementScreen(
                    workspaces = listOf(workspace),
                    exams = listOf(WrittenExam(10, "Fractions check", "intermediate",
                        listOf(WrittenExamQuestion("Explain fractions.", "short_answer", 5)))),
                    busy = false,
                    assign = { org, group, exam, due -> assigned.value = "$org:$group:$exam:$due" },
                    overrideMark = { org, submission, index, marks, reason ->
                        reviewed.value = "$org:$submission:$index:$marks:$reason"
                    },
                    createExam = {},
                    close = {}
                )
            }
        }

        compose.onNodeWithTag("create-exam-assignment-8").performScrollTo().performClick()
        compose.waitUntil(timeoutMillis = 5000) { assigned.value.startsWith("8:21:10:") }
        assertEquals("8:21:10:null", assigned.value)
        compose.onNodeWithText("Explain fractions.").performScrollTo().assertIsDisplayed()
        val markField = compose.onNodeWithTag("override-mark-44:0").performScrollTo()
        markField.performTextClearance()
        markField.performTextInput("4")
        compose.onNodeWithText("Reason for change (at least 5 characters)").performScrollTo()
            .performTextInput("Reviewed against the answer guide.")
        compose.onNodeWithTag("save-exam-override-44:0").performScrollTo().performClick()
        compose.waitUntil(timeoutMillis = 5000) { reviewed.value.isNotEmpty() }
        assertEquals("8:44:0:4.0:Reviewed against the answer guide.", reviewed.value)
    }
}


@RunWith(AndroidJUnit4::class)
class NativeAndroidLearnerPassportTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun passportShowsReviewedProgressAndOffersExplicitJsonExport() {
        var exports = 0
        val passport = LearnerPassport(
            asOf = "2026-10-29T10:00:00.000Z",
            items = listOf(LearnerPassportItem(
                id = 81, concept = "Fractions", status = "resolved",
                createdAt = "2026-10-01T10:00:00.000Z", updatedAt = "2026-10-29T10:00:00.000Z",
                outcome = LearnerPassportOutcome(46.0, 70.0, 24.0)
            )),
            learningDna = listOf(LearnerPassportDna(81, "2026-10-29T10:00:00.000Z",
                "demonstrated", "Fractions", 12)),
            provenance = "Published result snapshots and educator-reviewed support records.",
            interpretation = "Progress is observed, not proof of cause.",
            json = "{\"version\":1}"
        )
        compose.setContent {
            MaterialTheme {
                NativeLearnerPassportScreen(
                    passport = passport, busy = false, message = null,
                    refresh = {}, share = { exports++ }, close = {}
                )
            }
        }
        compose.onNodeWithText("Your private learning progress").assertIsDisplayed()
        compose.onNodeWithText(
            "This account-bound view includes educator-reviewed support progress and published result comparisons. Conversations, staff contact details, and unreviewed narratives are excluded.",
            substring = true
        ).fetchSemanticsNode()
        compose.onNodeWithText("Published results · 46.0% to 70.0%").fetchSemanticsNode()
        compose.onNodeWithText("Export JSON").assertIsEnabled().performClick()
        assertEquals(1, exports)
    }
}


@RunWith(AndroidJUnit4::class)
class NativeEducationCommandPrivacyTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun overviewExplainsSuppressionAndUnofficialStatus() {
        compose.setContent {
            MaterialTheme {
                NativeEducationCommandScreen(
                    snapshot = EducationCommandSnapshot(
                        year = 2026,
                        institutions = 1,
                        schools = listOf(EducationCommandSchool(
                            id = 9001,
                            name = "Cabo Valley School",
                            learnerCount = null,
                            attendanceRate = 84,
                            privacySuppressed = true
                        )),
                        minimumCohort = 10,
                        nationalVerified = false,
                        officialDbEData = false
                    ),
                    busy = false,
                    message = null,
                    refresh = {},
                    close = {}
                )
            }
        }

        val content = compose.onNodeWithTag("education-command-content")
        content.performScrollToNode(hasText("Learner count suppressed for privacy (fewer than 10)"))
        compose.onNodeWithText("Learner count suppressed for privacy (fewer than 10)").assertIsDisplayed()
        content.performScrollToNode(hasText("CABO has not verified this as national or official education data."))
        compose.onNodeWithText("CABO has not verified this as national or official education data.").assertIsDisplayed()
    }
}


@RunWith(AndroidJUnit4::class)
class NativeSchoolIntelligencePrivacyTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun signalsAreLabeledForHumanReviewAndAttendanceAsRecordedData() {
        compose.setContent {
            MaterialTheme {
                NativeSchoolIntelligenceScreen(
                    organizationName = "Cabo Valley School",
                    yearText = "2026",
                    snapshot = SchoolIntelligenceSnapshot(
                        year = 2026,
                        attendanceRecords = 3,
                        attendanceCounts = mapOf("present" to 2, "absent" to 1),
                        studentsReviewed = 1,
                        attentionNeeded = 1,
                        learners = listOf(SchoolIntelligenceLearner(
                            learnerId = "learner-123",
                            grade = "Form 2",
                            average = 45.0,
                            attendanceRate = 66.0,
                            subjectsAtRisk = listOf("Mathematics"),
                            supportPlans = 1
                        )),
                        subjectBelow = 50.0,
                        attendanceBelow = 80.0,
                        officialDistrictData = false
                    ),
                    busy = false,
                    message = null,
                    onYearText = {},
                    refresh = {},
                    close = {}
                )
            }
        }

        val content = compose.onNodeWithTag("school-intelligence-content")
        content.performScrollToNode(hasText("Low marks and absences are prompts for human support. They are not automated punishments, psychological labels or progression decisions."))
        compose.onNodeWithText("Educator review only").assertIsDisplayed()
        content.performScrollToNode(hasText(
            "Only accounts authorised by this school can load these records. Attendance figures are recorded entries, not verified district data.",
            substring = true
        ))
        compose.onNodeWithText(
            "Only accounts authorised by this school can load these records. Attendance figures are recorded entries, not verified district data.",
            substring = true
        ).assertIsDisplayed()
        content.performScrollToNode(hasText("learner-123"))
        compose.onNodeWithText("Educator review: Mathematics").fetchSemanticsNode()
        compose.onNodeWithText("Official district data").fetchSemanticsNode()
    }
}


@RunWith(AndroidJUnit4::class)
class NativeSchoolProgressionConfirmationTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun progressionRequiresExplicitConfirmationBeforeSubmitting() {
        var submittedDecision: String? = null
        var submissions = 0
        val savingEnrollmentId = mutableStateOf<Int?>(null)
        val candidate = SchoolProgressionCandidate(
            enrollmentId = 41, learnerId = "learner-321", stage = "Form 1",
            academicYear = 2026, nextGrade = "Form 2"
        )
        compose.setContent {
            MaterialTheme {
                NativeSchoolProgressionScreen(
                    organizationName = "Cabo Valley School",
                    yearText = "2026",
                    snapshot = SchoolProgressionSnapshot(2026, listOf(candidate), emptyList()),
                    busy = false,
                    savingEnrollmentId = savingEnrollmentId.value,
                    message = null,
                    error = null,
                    onYearText = {},
                    refresh = {},
                    decide = { candidate, decision ->
                        submittedDecision = decision
                        submissions += 1
                        savingEnrollmentId.value = candidate.enrollmentId
                    },
                    close = {}
                )
            }
        }

        compose.onNodeWithText(
            "Promoting or repeating creates a next-year enrolment and completes the previous year. CABO does not decide progression."
        ).fetchSemanticsNode()
        compose.onNodeWithText("Promote to Form 2").performClick()
        compose.onNodeWithText("Confirm promotion for this learner?").assertIsDisplayed()
        assertEquals(null, submittedDecision)
        compose.onNodeWithText("Confirm decision").performClick()
        assertEquals("promote", submittedDecision)
        assertEquals(1, submissions)
        compose.onNodeWithText("Promote to Form 2").assertIsNotEnabled()
    }

    @Test
    fun changingTheYearClearsTheReviewedCandidatesAndPendingDecision() {
        val candidate = SchoolProgressionCandidate(
            enrollmentId = 41, learnerId = "learner-321", stage = "Form 1",
            academicYear = 2026, nextGrade = "Form 2"
        )
        val year = mutableStateOf("2026")
        val snapshot = mutableStateOf<SchoolProgressionSnapshot?>(
            SchoolProgressionSnapshot(2026, listOf(candidate), emptyList())
        )
        var submittedDecision: String? = null
        compose.setContent {
            MaterialTheme {
                NativeSchoolProgressionScreen(
                    organizationName = "Cabo Valley School",
                    yearText = year.value,
                    snapshot = snapshot.value,
                    busy = false,
                    savingEnrollmentId = null,
                    message = null,
                    error = null,
                    onYearText = { next ->
                        year.value = next
                        if (next.toIntOrNull() != snapshot.value?.year) snapshot.value = null
                    },
                    refresh = {},
                    decide = { _, decision -> submittedDecision = decision },
                    close = {}
                )
            }
        }

        compose.onNodeWithText("Promote to Form 2").assertIsDisplayed()
        compose.onNodeWithText("Promote to Form 2").performClick()
        compose.onNodeWithText("Confirm promotion for this learner?").assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()

        compose.onNodeWithText("Current academic year").performTextClearance()
        compose.onNodeWithText("Current academic year").performTextInput("2027")
        assertEquals(0, compose.onAllNodesWithText("Promote to Form 2").fetchSemanticsNodes().size)
        assertEquals(0, compose.onAllNodesWithText("Confirm promotion for this learner?").fetchSemanticsNodes().size)
        assertEquals(null, submittedDecision)
    }

    @Test
    fun staleSnapshotCannotOpenAProgressionDecision() {
        val candidate = SchoolProgressionCandidate(
            enrollmentId = 41, learnerId = "learner-321", stage = "Form 1",
            academicYear = 2026, nextGrade = "Form 2"
        )
        compose.setContent {
            MaterialTheme {
                NativeSchoolProgressionScreen(
                    organizationName = "Cabo Valley School",
                    yearText = "2027",
                    snapshot = SchoolProgressionSnapshot(2026, listOf(candidate), emptyList()),
                    busy = false,
                    savingEnrollmentId = null,
                    message = null,
                    error = null,
                    onYearText = {},
                    refresh = {},
                    decide = { _, _ -> error("A stale candidate must not be submitted") },
                    close = {}
                )
            }
        }

        assertEquals(0, compose.onAllNodesWithText("Promote to Form 2").fetchSemanticsNodes().size)
        compose.onNodeWithText("The reviewed year does not match the current selection. Refresh enrolments before making a decision.")
            .assertIsDisplayed()
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidChildProgressTest {
    @get:Rule
    val compose = createComposeRule()

    private fun sample(): org.json.JSONObject = org.json.JSONObject("""
        {"learnerId":"cabo-fixture-learner-south-a","learnerName":"Lerato Mahlobo","organizationId":12,
         "organization":"[DEMO] Ubuntu Future","grade":"Grade 12","year":2026,"visibility":"verified_guardian","official":false,
         "overall":{"current":72.5,"previous":68.0,"change":4.5,"trend":"improving","terms":[{"period":"Term 1","percentage":68.0},{"period":"Term 2","percentage":72.5}]},
         "outlook":{"status":"watch","reasons":["one or more subjects need watching"]},
         "subjects":[{"subject":"Mathematics","current":82,"change":2,"trend":"steady","outlook":{"status":"on_track","reason":""},
                      "standing":{"available":true,"cohortSize":6,"classAverage":70,"band":"top_quarter","differenceFromAverage":12}},
                     {"subject":"Physical Sciences","current":55,"change":-7,"trend":"declining","outlook":{"status":"watch","reason":"Result dropped"},
                      "standing":{"available":false,"reason":"Shown only when at least 5 learners have results"}}],
         "highlights":{"strongest":["Mathematics"],"mostImproved":[],"focusAreas":[{"subject":"Physical Sciences","status":"watch","reason":"Result dropped"}]},
         "attendance":{"recordedDays":40,"rate":92.5,"trend":"steady"},
         "recentResults":[{"subject":"Mathematics","assessment":"Test 2","percentage":140}],
         "method":{"notAPrediction":"Not a forecast."}}
    """.trimIndent())

    @Test
    fun parsesTheServerProjectionAndClampsUntrustedValues() {
        val progress = parseChildProgress(sample())!!
        assertEquals("watch", progress.outlookStatus)
        assertEquals(2, progress.subjects.size)
        assertEquals(70, progress.subjects[0].standing.classAverage)
        assertEquals(false, progress.subjects[1].standing.available)
        assertEquals(null, progress.subjects[1].standing.classAverage)
        assertEquals(100.0, progress.recentResults.single().percentage, 0.0)
        assertEquals("Not a forecast.", progress.method)
    }

    @Test
    fun rejectsResponsesThatAreNotForAVerifiedGuardian() {
        assertEquals(null, parseChildProgress(sample().put("visibility", "public")))
        assertEquals(null, parseChildProgress(sample().put("organizationId", 0)))
        assertEquals(null, parseChildProgress(sample().put("learnerId", "")))
        assertEquals(null, parseChildProgress(sample().apply { remove("outlook") }))
        val unknown = parseChildProgress(sample().put("outlook", org.json.JSONObject().put("status", "excellent")))!!
        assertEquals("not_enough_data", unknown.outlookStatus)
    }

    @Test
    fun cardShowsOutlookClassAverageAndPrivacyNote() {
        compose.setContent { MaterialTheme { ChildProgressCard(parseChildProgress(sample())!!) } }
        compose.onNodeWithText("Outlook: Worth watching").assertIsDisplayed()
        compose.onNodeWithText("Class average 70% · Top quarter of the class").assertExists()
        compose.onNodeWithText("Shown only when at least 5 learners have results").assertExists()
        compose.onNodeWithText("Not a forecast.").assertExists()
    }

    @Test
    fun verifiedProgressDisplaysOnlyPublishedFamilyMessageFields() {
        val row = sample().put("familyUpdates", org.json.JSONArray("""
            [{"id":4,"message":"Practise fractions together this week.","publishedAt":"2026-05-01T09:00:00.000Z",
              "privateNote":"Private review evidence"},
             {"message":123},{"message":"   "}]
        """.trimIndent()))
        assertEquals(emptyList<ChildFamilyUpdate>(), parseChildProgress(sample())!!.familyUpdates)
        val progress = parseChildProgress(row)!!
        assertEquals("Practise fractions together this week.", progress.familyUpdates.single().message)
        compose.setContent { MaterialTheme { ChildProgressCard(progress) } }
        compose.onNodeWithText("Support updates from school").assertIsDisplayed()
        compose.onNodeWithText("Practise fractions together this week.").assertIsDisplayed()
        compose.onNodeWithText("Private review evidence").assertDoesNotExist()
    }

    @Test
    fun offlineParentDemoIncludesSyntheticProgress() {
        val demo = NativeDemoData.parent().childProgress.single()
        assertEquals("synthetic-learner-7301", demo.learnerId)
        assertEquals(true, demo.method.startsWith("Demo records only"))
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidStudyTutorTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun tutorShowsGroundedAnswerWithCitationAndReviewLabel() {
        var askedMaterial = 0
        compose.setContent {
            MaterialTheme {
                NativeTutorScreen(
                    materials = listOf(MaterialSummary(9, "Fractions notes")),
                    ask = { materialId, question ->
                        askedMaterial = materialId
                        assertEquals("What is a fraction?", question)
                        TutorAnswer(9, "Fractions notes", "A fraction names equal parts of a whole.",
                            listOf(TutorCitation("A fraction names equal parts of one whole.")), true)
                    },
                    askTeacher = {},
                    close = {}
                )
            }
        }
        compose.onNodeWithTag("tutor-question").performTextInput("What is a fraction?")
        compose.onNodeWithTag("tutor-send").performClick()
        compose.waitUntil(timeoutMillis = 5000) { compose.onAllNodesWithText("A fraction names equal parts of a whole.").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(9, askedMaterial)
        compose.onNodeWithText("A fraction names equal parts of one whole.", substring = true).assertIsDisplayed()
        compose.onNodeWithText("check with your teacher", substring = true).assertIsDisplayed()
    }

    @Test
    fun tutorShowsFriendlyErrorWhenAiIsUnavailable() {
        compose.setContent {
            MaterialTheme {
                NativeTutorScreen(
                    materials = listOf(MaterialSummary(9, "Fractions notes")),
                    ask = { _, _ -> throw IllegalStateException("CABO API HTTP 503") },
                    askTeacher = {}, close = {}
                )
            }
        }
        compose.onNodeWithTag("tutor-question").performTextInput("Explain this section")
        compose.onNodeWithTag("tutor-send").performClick()
        compose.waitUntil(timeoutMillis = 5000) { compose.onAllNodesWithText("isn't switched on", substring = true).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test
    fun safeguardingQuestionIsNotSentAndOffersATeacher() {
        var sent = false
        var teacher = false
        compose.setContent {
            MaterialTheme {
                NativeTutorScreen(
                    materials = listOf(MaterialSummary(9, "Fractions notes")),
                    ask = { _, _ -> sent = true; error("must not be called") },
                    askTeacher = { teacher = true }, close = {}
                )
            }
        }
        compose.onNodeWithTag("tutor-question").performTextInput("someone is hurting me at home")
        compose.onNodeWithTag("tutor-send").performClick()
        compose.onNodeWithTag("tutor-trusted-adult").assertIsDisplayed()
        compose.onNodeWithText("Ask a teacher for help").performClick()
        assertEquals(false, sent)
        assertEquals(true, teacher)
    }

    @Test
    fun tutorWithoutMaterialsExplainsWhatToDo() {
        compose.setContent {
            MaterialTheme { NativeTutorScreen(materials = emptyList(), ask = { _, _ -> error("no") }, askTeacher = {}, close = {}) }
        }
        compose.onNodeWithTag("tutor-no-materials").assertIsDisplayed()
    }
}

@RunWith(AndroidJUnit4::class)
class NativeAndroidDevelopmentPlanTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun sportsPlanIsDraftedAndLabelledForReview() {
        var sent: DevelopmentPlanRequest? = null
        compose.setContent {
            MaterialTheme {
                NativeDevelopmentPlanScreen(draft = { request ->
                    sent = request
                    DevelopmentPlan("Netball passing plan", "A draft to improve passing accuracy.",
                        listOf(DevelopmentRecommendation("sport", "Improve chest-pass accuracy",
                            listOf("Warm up gently.", "Pass against a wall."), "Count clean passes", 3)),
                        "A coach should review this plan before use.", fromTemplate = false, warning = null)
                }, close = {})
            }
        }
        compose.onNodeWithTag("plan-activity").performTextInput("Netball")
        compose.onNodeWithTag("plan-goal").performTextInput("Improve my passing")
        compose.onNodeWithTag("plan-generate").performScrollTo().performClick()
        compose.waitUntil(timeoutMillis = 5000) { compose.onAllNodesWithText("Netball passing plan").fetchSemanticsNodes().isNotEmpty() }
        assertEquals("sport", sent?.observations?.single()?.area)
        compose.onNodeWithText("AI draft · needs review").assertIsDisplayed()
    }

    @Test
    fun invalidPlanInputIsNotSent() {
        var called = false
        compose.setContent {
            MaterialTheme { NativeDevelopmentPlanScreen(draft = { called = true; error("must not be called") }, close = {}) }
        }
        compose.onNodeWithTag("plan-generate").performScrollTo().performClick()
        compose.onNodeWithTag("plan-message").assertIsDisplayed()
        assertEquals(false, called)
    }
}
