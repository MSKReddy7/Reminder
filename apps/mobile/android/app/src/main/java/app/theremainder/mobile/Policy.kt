package app.theremainder.mobile

internal object Policy {
    fun dockHint(ringing:Boolean,preview:Boolean,outside:Boolean):String {
        val action=if(ringing && !preview)"snooze" else "close"
        return if(outside)"Tap anywhere to $action" else "Tap the panel to $action"
    }

    // The same path runs backwards when the user closes or reverses the panel.
    private fun smoothStep(t:Float):Float {
        val x=t.coerceIn(0f,1f)
        return x*x*(3f-2f*x)
    }
    fun slideWidth(progress:Float)=smoothStep(progress/.72f)
    fun slideHeight(progress:Float)=smoothStep((progress-.12f)/.88f)
    fun slideOffset(height:Int,expandedHeight:Int)=.72f*(height-expandedHeight)
    fun dockTop(requested:Int,displayHeight:Int,dockHeight:Int)=requested.coerceIn(0,maxOf(0,displayHeight-dockHeight))
    fun dockActive(minute:Int,pending:Int,enabled:Boolean,paused:Boolean,start:Int)=
        minute in start..1439 && pending>0 && enabled && !paused

    // Short intervals use local clock multiples. A zero slot waits for the first eligible minute.
    data class Window(val period:Int,val slot:Long,val next:Long)
    fun window(now:Long,starts:List<Long>,end:Long,intervals:List<Int>,minuteOfHour:Int=((now/60000L)%60).toInt()):Window {
        if(now>=end)return Window(-1,0,end)
        val period=starts.indexOfLast { it<=now }
        if(period<0)return Window(-1,0,starts.first())
        val start=starts[period]
        val step=intervals[period].coerceIn(1,1440)
        if(step<60){
            val hour=checkSlot(now)-minuteOfHour*60000L
            val multiple=minuteOfHour/step*step
            val slot=hour+multiple*60000L
            val next=hour+minOf(60,multiple+step)*60000L
            return Window(period,if(slot<start)0 else slot,minOf(next,starts.getOrNull(period+1)?:end))
        }
        val duration=step*60000L
        val slot=start+((now-start)/duration)*duration
        return Window(period,slot,minOf(slot+duration,starts.getOrNull(period+1)?:end))
    }

    fun needsCheck(automatic:Int,pending:Int,dateCheck:Boolean,force:Boolean)=
        automatic>0 && (pending>0 || dateCheck || force)
    fun refreshSlot(now:Long,minute:Int,step:Int)=checkSlot(now)-(minute%step.coerceIn(1,1440))*60000L
    fun checkSlot(now: Long) = now / 60000L * 60000L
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

}
