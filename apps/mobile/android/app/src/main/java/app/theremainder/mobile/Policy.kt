package app.theremainder.mobile

internal object Policy {
    // The same path runs backwards when the user closes or reverses the panel.
    private fun smoothStep(t:Float):Float {
        val x=t.coerceIn(0f,1f)
        return x*x*(3f-2f*x)
    }
    fun slideWidth(progress:Float)=smoothStep(progress/.72f)
    fun slideHeight(progress:Float)=smoothStep((progress-.12f)/.88f)
    fun slideOffset(height:Int,expandedHeight:Int)=.72f*(height-expandedHeight)
    fun dockTop(requested:Int,displayHeight:Int,dockHeight:Int)=requested.coerceIn(0,maxOf(0,displayHeight-dockHeight))
    const val dockMinute=17*60
    fun dockActive(minute:Int,pending:Int,enabled:Boolean,paused:Boolean,dismissed:Boolean,start:Int=dockMinute)=
        minute in start.coerceIn(0,1439) until 1440 && pending>0 && enabled && !paused && !dismissed

    const val interval = 300000L
    const val halfHour = 1800000L
    fun needsCheck(automatic:Int,pending:Int,dateCheck:Boolean,force:Boolean)=
        automatic>0 && (pending>0 || dateCheck || force)
    fun checkSlot(now: Long) = now / 60000L * 60000L
    fun noticeSlot(now: Long, noon: Long, evening: Long, night: Long) = when {
        now < noon -> 0L
        now < evening -> noon
        now < night -> evening + (now-evening)/halfHour*halfHour
        else -> night + (now-night)/interval*interval
    }

    // Measurements from the 576 px portrait Clock recording. Keep the same
    // scale in landscape using the short edge and center on the live cutout.
    class ClockBounds(private val shortEdge:Int) {
        private fun px(n:Int)=(n*shortEdge.coerceIn(1,1440)+288)/576
        val top=px(9)
        val width=px(212)
        val height=px(51)
        val icon=px(32)
        val iconInset=px(16)
        val timeInset=px(19)
        val timeSize=px(20)
        val side=px(6)
        val radius=px(33)
        val panelHeight=px(142)
        val contentInset=px(32)
        val bigTimeSize=px(26)
    }
    fun clockBounds(width:Int,height:Int)=ClockBounds(minOf(width,height))

    fun offset(screen: Int, width: Int, margin: Int, center: Int): Int {
        val room=(screen-width).coerceAtLeast(0)
        val inset=margin.coerceIn(0,room/2)
        return (center-width/2).coerceIn(inset,room-inset)
    }

    fun nextRing(now: Long, minutes: Long, end: Long): Long =
        if (minutes <= 0) end else minOf(end, now + minutes * 60000L)

    fun shouldRing(now: Long, start: Long, end: Long, deferred: Long, stopped: Boolean, pending: Int): Boolean =
        pending > 0 && !stopped && now >= start && now >= deferred && now < end

}
