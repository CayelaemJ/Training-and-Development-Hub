package za.co.cabosolutions.learninghub

import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.IOException

@RunWith(AndroidJUnit4::class)
class NativeSchoolWrittenWorkContractTest {
    @Test
    fun schoolPickerExcludesAnotherRoleAndUnaffiliatedPlatformEntries() {
        val rows = JSONArray("""[
            {"id":2,"name":"Fixture School","role":"learner"},
            {"id":3,"name":"Test College","role":"owner"},
            {"id":4,"name":"Other School","role":"learner","member":false}
        ]""")
        assertEquals(listOf(WrittenWorkSchool(2, "Fixture School")), NativeSchoolWrittenWork.schools(rows))
    }

    @Test
    fun pendingReceiptHasNoMarkAndChangedScopeOrBrokenCursorsAreRejected() {
        val raw = JSONObject("""{"id":9,"title":"Fractions","dueAt":null,"questions":[
            {"prompt":"Explain a half.","maxMarks":2}],"receipt":{"submittedAt":"2026-12-04T12:00:00Z",
            "result":null},"previouslySubmitted":false}""")
        val work = NativeSchoolWrittenWork.detail(raw, 9)
        assertNotNull(work.receipt)
        assertNull(work.receipt?.result)
        assertThrows(IllegalArgumentException::class.java) { NativeSchoolWrittenWork.detail(raw, 90) }
        val duplicate = JSONObject("""{"items":[{"id":9,"title":"Fractions"}],"next":9}""")
        assertThrows(IllegalArgumentException::class.java) { NativeSchoolWrittenWork.page(duplicate, 9) }
    }

    @Test
    fun answerValidationChecksTrimmedContentAndTotalEncodedBytes() {
        assertEquals("One half", NativeSchoolWrittenWork.submission(listOf("  One half\n"))?.getJSONArray("answers")?.getString(0))
        assertNull(NativeSchoolWrittenWork.submission(listOf(" ")))
        assertNull(NativeSchoolWrittenWork.submission(listOf("1\u0000")))
        assertNull(NativeSchoolWrittenWork.submission(List(15) { "é".repeat(6000) }))
        assertNull(NativeSchoolWrittenWork.submission(List(16) { "One half" }))
    }
}

@RunWith(AndroidJUnit4::class)
class NativeSchoolWrittenWorkFlowTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun interruptedSubmissionKeepsAnswersAndRetryShowsHumanMarkingReceipt() {
        val work = SchoolWorkDetail(9, "Fractions check", null,
            listOf(SchoolWorkQuestion("Explain one half.", 2)), null, false)
        val sent = mutableListOf<Pair<Pair<Int, Int>, List<String>>>()
        compose.setContent {
            MaterialTheme {
                NativeSchoolWrittenWorkScreen(
                    loadSchools = { listOf(WrittenWorkSchool(2, "Fixture School")) },
                    loadPage = { school, after ->
                        assertEquals(2, school)
                        assertNull(after)
                        SchoolWorkPage(listOf(SchoolWorkItem(work.id, work.title, null, null, null)), null)
                    },
                    loadAssignment = { school, id ->
                        assertEquals(2, school)
                        assertEquals(9, id)
                        work
                    },
                    submit = { school, id, answers ->
                        sent.add((school to id) to answers)
                        if (sent.size == 1) throw IOException()
                        SchoolWorkReceipt("2026-12-04T12:00:00Z", null)
                    }, openPractice = null, close = {}
                )
            }
        }
        val content = compose.onNodeWithTag("school-written-work-content")
        content.performScrollToNode(hasTestTag("school-written-work-9"))
        compose.onNodeWithTag("school-written-work-9").performClick()
        content.performScrollToNode(hasTestTag("school-written-answer-0"))
        compose.onNodeWithTag("school-written-answer-0").performTextInput("One of two equal parts.")
        content.performScrollToNode(hasTestTag("submit-school-written-work"))
        compose.onNodeWithTag("submit-school-written-work").performClick()
        content.performScrollToNode(hasText("We could not confirm your submission.", substring = true))
        compose.onNodeWithText("We could not confirm your submission.", substring = true).assertIsDisplayed()
        content.performScrollToNode(hasTestTag("school-written-answer-0"))
        compose.onNodeWithTag("school-written-answer-0").assertTextContains("One of two equal parts.")
        content.performScrollToNode(hasTestTag("submit-school-written-work"))
        compose.onNodeWithTag("submit-school-written-work").performClick()
        content.performScrollToNode(hasTestTag("school-written-receipt"))
        compose.onNodeWithTag("school-written-receipt").assertTextContains("Submitted. Your school will mark your answers.")
        compose.runOnIdle { assertEquals(List(2) { (2 to 9) to listOf("One of two equal parts.") }, sent) }
    }
}
