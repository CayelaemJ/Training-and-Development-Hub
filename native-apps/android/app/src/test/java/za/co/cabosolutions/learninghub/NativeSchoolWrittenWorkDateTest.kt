package za.co.cabosolutions.learninghub

import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale
import java.util.TimeZone

class NativeSchoolWrittenWorkDateTest {
    @Test
    fun deadlineNearMidnightDisplaysTheLocalDayAndTime() {
        val local = NativeSchoolWrittenWork.dueDate("2026-12-04T22:30:00.000Z", TimeZone.getTimeZone("Africa/Gaborone"), Locale.UK)
        assertTrue(local, local.contains("5 Dec"))
        assertTrue(local, local.contains("00:30"))
    }
}
