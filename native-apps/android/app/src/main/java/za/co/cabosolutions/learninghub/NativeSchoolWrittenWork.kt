package za.co.cabosolutions.learninghub

import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.text.ParseException
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

internal data class WrittenWorkSchool(val id: Int, val name: String)
internal data class SchoolWorkItem(
    val id: Int, val title: String, val dueAt: String?, val submittedAt: String?, val reviewedAt: String?
)
internal data class SchoolWorkPage(val items: List<SchoolWorkItem>, val next: Int?)
internal data class SchoolWorkQuestion(val prompt: String, val maxMarks: Int)
internal data class SchoolWorkFeedback(val awardedMarks: Double, val maxMarks: Double, val feedback: String)
internal data class SchoolWorkResult(val awardedMarks: Double, val maxMarks: Double, val marks: List<SchoolWorkFeedback>)
internal data class SchoolWorkReceipt(val submittedAt: String, val result: SchoolWorkResult?)
internal data class SchoolWorkDetail(
    val id: Int, val title: String, val dueAt: String?, val questions: List<SchoolWorkQuestion>,
    val receipt: SchoolWorkReceipt?, val previouslySubmitted: Boolean
)

internal object NativeSchoolWrittenWork {
    const val MAX_ANSWER_LENGTH = 6000

    fun dueDate(iso: String, zone: TimeZone = TimeZone.getDefault(), locale: Locale = Locale.getDefault()): String {
        val parsed = try {
            SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT).apply {
                isLenient = false
                timeZone = TimeZone.getTimeZone("UTC")
            }.parse(iso)
        } catch (_: ParseException) {
            null
        }
        return parsed?.let { DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, locale).apply {
            timeZone = zone
        }.format(it) } ?: iso
    }

    fun schools(rows: JSONArray): List<WrittenWorkSchool> = (0 until rows.length()).mapNotNull { index ->
        val row = rows.getJSONObject(index)
        val id = row.optInt("id")
        val name = row.optString("name")
        if (row.optString("role") == "learner" && row.optBoolean("member", true) && id > 0 && name.isNotBlank())
            WrittenWorkSchool(id, name) else null
    }

    fun page(row: JSONObject, after: Int?): SchoolWorkPage {
        val items = row.getJSONArray("items").objects(20).map { item ->
            SchoolWorkItem(item.getInt("id"), item.getString("title"), item.textOrNull("dueAt"),
                item.textOrNull("submittedAt"), item.textOrNull("reviewedAt"))
        }
        require(items.firstOrNull()?.let { it.id > (after ?: 0) } != false)
        require(items.zipWithNext().all { (previous, current) -> previous.id < current.id })
        val next = if (row.isNull("next")) null else row.getInt("next").also { require(it == items.lastOrNull()?.id) }
        return SchoolWorkPage(items, next)
    }

    fun detail(row: JSONObject, id: Int): SchoolWorkDetail {
        require(row.getInt("id") == id)
        val questions = row.getJSONArray("questions").objects(15).map { question ->
            SchoolWorkQuestion(question.getString("prompt"), question.getInt("maxMarks").also { require(it in 1..25) })
        }
        require(questions.isNotEmpty())
        return SchoolWorkDetail(id, row.getString("title"), row.textOrNull("dueAt"), questions,
            row.optJSONObject("receipt")?.let { receipt(it, questions.size) }, row.getBoolean("previouslySubmitted"))
    }

    fun receipt(row: JSONObject, questionCount: Int): SchoolWorkReceipt {
        val result = row.optJSONObject("result")?.let { reviewed ->
            val marks = reviewed.getJSONArray("marks").objects(15).map { mark ->
                val max = mark.getDouble("maxMarks")
                SchoolWorkFeedback(mark.getDouble("awardedMarks").also { require(it in 0.0..max) }, max,
                    mark.getString("feedback"))
            }
            require(marks.size == questionCount)
            val max = reviewed.getDouble("maxMarks")
            SchoolWorkResult(reviewed.getDouble("awardedMarks").also { require(it in 0.0..max) }, max, marks)
        }
        return SchoolWorkReceipt(row.getString("submittedAt"), result)
    }

    fun submission(answers: List<String>): JSONObject? {
        if (answers.size !in 1..15) return null
        val trimmed = answers.map(String::trim)
        if (trimmed.any { it.isEmpty() || it.length > MAX_ANSWER_LENGTH || '\u0000' in it }) return null
        return JSONObject().put("answers", JSONArray(trimmed)).takeIf {
            it.toString().toByteArray(Charsets.UTF_8).size < 80_000
        }
    }

    private fun JSONObject.textOrNull(name: String): String? = if (isNull(name)) null else getString(name)

    private fun JSONArray.objects(limit: Int): List<JSONObject> {
        require(length() <= limit)
        return List(length(), ::getJSONObject)
    }
}
