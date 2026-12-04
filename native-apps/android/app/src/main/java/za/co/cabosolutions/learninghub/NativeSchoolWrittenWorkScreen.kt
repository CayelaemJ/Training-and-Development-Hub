package za.co.cabosolutions.learninghub

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun NativeSchoolWrittenWorkScreen(
    loadSchools: suspend () -> List<WrittenWorkSchool>,
    loadPage: suspend (Int, Int?) -> SchoolWorkPage,
    loadAssignment: suspend (Int, Int) -> SchoolWorkDetail,
    submit: suspend (Int, Int, List<String>) -> SchoolWorkReceipt,
    openPractice: (() -> Unit)?,
    close: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var schools by remember { mutableStateOf<List<WrittenWorkSchool>?>(null) }
    var school by remember { mutableStateOf<WrittenWorkSchool?>(null) }
    var page by remember { mutableStateOf<SchoolWorkPage?>(null) }
    var detail by remember { mutableStateOf<SchoolWorkDetail?>(null) }
    // Answers stay in this screen's memory and leave with the account or assignment.
    var answers by remember { mutableStateOf<List<String>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    var checkSubmission by remember { mutableStateOf(false) }

    fun run(error: String, action: suspend () -> Unit) {
        if (busy) return
        busy = true
        message = null
        scope.launch {
            try { action() }
            catch (error: CancellationException) { throw error }
            catch (_: Exception) { message = error }
            finally { busy = false }
        }
    }

    fun chooseSchool(selected: WrittenWorkSchool) {
        run("We could not load your school exams. Check your connection and try again.") {
            school = selected
            page = loadPage(selected.id, null)
        }
    }

    suspend fun findSchools() {
        val available = loadSchools()
        schools = available
        if (available.size == 1) {
            val onlySchool = available.single()
            school = onlySchool
            page = loadPage(onlySchool.id, null)
        }
    }

    fun back(discard: Boolean = false) {
        if (busy) return
        if (!discard && detail != null && answers.any(String::isNotBlank)) {
            confirmDiscard = true
            return
        }
        message = null
        if (detail != null) {
            detail = null
            answers = emptyList()
            checkSubmission = false
        } else if (school != null && (schools?.size ?: 0) > 1) {
            school = null
            page = null
        } else close()
    }

    LaunchedEffect(Unit) {
        run("We could not load your school exams. Check your connection and try again.") { findSchools() }
    }
    BackHandler { back() }
    if (confirmDiscard) {
        AlertDialog(onDismissRequest = { confirmDiscard = false }, title = { Text("Leave this exam?") },
            text = { Text("Your unsent answers will be cleared from this device.") },
            confirmButton = { TextButton(onClick = { confirmDiscard = false; back(discard = true) }) { Text("Leave exam") } },
            dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep writing") } })
    }

    Scaffold(topBar = {
        Surface(color = MaterialTheme.colorScheme.primaryContainer) {
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(onClick = { back() }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("Back") }
                Text("School written exams", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            }
        }
    }) { insets ->
        val selected = school
        val current = detail
        val assignments = page
        LazyColumn(Modifier.fillMaxSize().padding(insets).testTag("school-written-work-content"), contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            message?.let { error -> item {
                Text(error, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
            } }
            if (selected == null) {
                item { Text("Your school sets and marks this work.") }
                schools?.let { available ->
                    if (available.isEmpty()) item { Text("No school has enrolled this account as a learner yet.") }
                    items(available, key = { it.id }) { option ->
                        OutlinedButton(onClick = { chooseSchool(option) }, enabled = !busy,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(option.name) }
                    }
                }
                if (schools == null && !busy) item {
                    Button(onClick = { run("Your schools could not be loaded. Try again.") { findSchools() } },
                        modifier = Modifier.heightIn(min = 48.dp)) { Text("Try again") }
                }
            } else if (current == null) {
                item { Text(selected.name, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium) }
                if (assignments == null && !busy) item {
                    Button(onClick = { chooseSchool(selected) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Try again") }
                }
                if (assignments?.items?.isEmpty() == true) item { Text("Your school has assigned no written exams yet.") }
                items(assignments?.items.orEmpty(), key = { it.id }) { assignment ->
                    OutlinedButton(onClick = {
                        run("The exam could not be opened. Try again or ask your school for help.") {
                            val opened = loadAssignment(selected.id, assignment.id)
                            answers = List(opened.questions.size) { "" }
                            detail = opened
                        }
                    }, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        .testTag("school-written-work-${assignment.id}")) {
                        Column {
                            Text(assignment.title)
                            assignment.dueAt?.let { Text("Due ${it.take(10)}") }
                            if (assignment.reviewedAt != null) Text("Marked by your school")
                            else if (assignment.submittedAt != null) Text("Submitted · Waiting for marking")
                        }
                    }
                }
                assignments?.next?.let { cursor -> item {
                    OutlinedButton(onClick = {
                        run("More exams could not be loaded. Try again.") {
                            val more = loadPage(selected.id, cursor)
                            page = more.copy(items = assignments.items + more.items)
                        }
                    }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("Load more exams") }
                } }
            } else {
                item {
                    Text(current.title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
                    current.dueAt?.let { Text("Due ${it.take(10)}") }
                }
                val receipt = current.receipt
                if (receipt != null) {
                    val result = receipt.result
                    item {
                        Text(if (result == null) "Submitted. Your school will mark your answers."
                            else "Marked by your school · ${result.awardedMarks} of ${result.maxMarks} marks",
                            Modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag("school-written-receipt"))
                    }
                    if (result == null) item {
                        OutlinedButton(onClick = {
                            run("Marking status could not be refreshed. Try again.") {
                                val refreshed = loadAssignment(selected.id, current.id)
                                require(refreshed.receipt != null)
                                detail = refreshed
                            }
                        }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("Refresh marking status") }
                    }
                    result?.marks?.forEachIndexed { index, mark -> item {
                        Text("Question ${index + 1} · ${mark.awardedMarks} of ${mark.maxMarks} marks",
                            style = MaterialTheme.typography.titleSmall)
                        Text(mark.feedback)
                    } }
                } else if (current.previouslySubmitted) {
                    item { Text("You already submitted this exam. Ask your school if you need a copy of your result.") }
                } else {
                    current.questions.forEachIndexed { index, question -> item(key = "question-$index") {
                        Text(question.prompt, style = MaterialTheme.typography.bodyLarge)
                        OutlinedTextField(value = answers[index], onValueChange = { value ->
                            if (value.length <= NativeSchoolWrittenWork.MAX_ANSWER_LENGTH) {
                                answers = answers.toMutableList().also { it[index] = value }
                            }
                        }, enabled = !busy, minLines = 3,
                            label = { Text("Answer ${index + 1} · ${question.maxMarks} marks") },
                            supportingText = { Text("${answers[index].length} / 6000 characters") },
                            modifier = Modifier.fillMaxWidth().testTag("school-written-answer-$index"))
                    } }
                    item {
                        Button(onClick = {
                            if (NativeSchoolWrittenWork.submission(answers) == null) {
                                message = "Shorten your answers and remove unsupported characters before submitting."
                            } else run("We could not confirm your submission. Check your connection or deadline, then retry with the same answers.") {
                                checkSubmission = true
                                val saved = submit(selected.id, current.id, answers)
                                detail = current.copy(receipt = saved)
                                answers = emptyList()
                                checkSubmission = false
                                page = page?.let { old -> old.copy(items = old.items.map { entry ->
                                    if (entry.id == current.id) entry.copy(submittedAt = saved.submittedAt) else entry
                                }) }
                            }
                        }, enabled = !busy && answers.all(String::isNotBlank), modifier = Modifier.fillMaxWidth()
                            .heightIn(min = 48.dp).testTag("submit-school-written-work")) { Text("Send answers to my school") }
                    }
                    if (checkSubmission) item {
                        OutlinedButton(onClick = {
                            run("Submission status could not be loaded. Your answers are still here.") {
                                val refreshed = loadAssignment(selected.id, current.id)
                                if (refreshed.receipt == null && !refreshed.previouslySubmitted) {
                                    message = "Your school has no submission yet. Your answers are still here."
                                } else {
                                    detail = refreshed
                                    answers = emptyList()
                                    checkSubmission = false
                                }
                            }
                        }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) { Text("Check submission status") }
                    }
                }
            }
            if (current == null && openPractice != null) item {
                TextButton(onClick = openPractice, enabled = !busy,
                    modifier = Modifier.heightIn(min = 48.dp)) { Text("Open personal written practice") }
            }
        }
    }
}
