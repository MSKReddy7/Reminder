package app.theremainder.mobile

internal object Policy {
    const val interval = 300000L
    const val halfHour = 1800000L
    fun checkSlot(now: Long) = now / 60000L * 60000L
    fun noticeSlot(now: Long, noon: Long, evening: Long, night: Long) = when {
        now < noon -> 0L
        now < evening -> noon
        now < night -> evening + (now-evening)/halfHour*halfHour
        else -> night + (now-night)/interval*interval
    }

    fun offset(screen: Int, width: Int, margin: Int, center: Int): Int =
        (center - width / 2).coerceIn(margin, maxOf(margin, screen - width - margin))

    fun nextRing(now: Long, minutes: Long, end: Long): Long =
        if (minutes <= 0) end else minOf(end, now + minutes * 60000L)

    fun shouldRing(now: Long, start: Long, end: Long, deferred: Long, stopped: Boolean, pending: Int): Boolean =
        pending > 0 && !stopped && now >= start && now >= deferred && now < end

}
