package app.theremainder.mobile

internal object Policy {
    const val interval = 300000L
    fun slot(now: Long, start: Long): Long = if (now < start) 0 else start + (now-start)/interval*interval
    fun nextCheck(now: Long, start: Long, end: Long, pending: Int): Long =
        if (pending == 0) end else if (now < start) start else minOf(end,slot(now,start)+interval)

    fun offset(screen: Int, width: Int, margin: Int, center: Int): Int =
        (center - width / 2).coerceIn(margin, maxOf(margin, screen - width - margin))

    fun nextRing(now: Long, minutes: Long, end: Long): Long =
        if (minutes <= 0) end else minOf(end, now + minutes * 60000L)

    fun shouldRing(now: Long, start: Long, end: Long, deferred: Long, stopped: Boolean, pending: Int): Boolean =
        pending > 0 && !stopped && now >= start && now >= deferred && now < end

    fun showProgress(now: Long, start: Long, enabled: Boolean, floating: Boolean, allowed: Boolean): Boolean =
        allowed && ((now >= start && enabled) || floating)
}
