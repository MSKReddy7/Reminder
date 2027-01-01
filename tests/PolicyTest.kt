package app.theremainder.mobile

fun main() {
    check(Policy.dockHint(false,false,true)=="Tap anywhere to close")
    check(Policy.dockHint(true,false,true)=="Tap anywhere to snooze")
    check(Policy.dockHint(true,true,true)=="Tap anywhere to close")
    check(Policy.dockHint(true,false,false)=="Tap the panel to snooze")
    check(Policy.dockHint(false,false,false)=="Tap the panel to close")
    check(!Policy.needsCheck(8,0,false,false))
    check(Policy.needsCheck(8,1,false,false))
    check(Policy.needsCheck(8,0,true,false))
    check(Policy.needsCheck(8,0,false,true))
    check(!Policy.needsCheck(0,0,true,true))
    check(Policy.slideWidth(0f)==0f && Policy.slideHeight(0f)==0f)
    check(Policy.slideWidth(1f)==1f && Policy.slideHeight(1f)==1f)
    check(Policy.slideWidth(.5f)>Policy.slideHeight(.5f))
    check(Policy.slideOffset(266,266)==0f)
    check(Policy.slideOffset(96,266)<0f)
    for(i in 1..100){
        val prev=(i-1)/100f
        val next=i/100f
        check(Policy.slideWidth(next)>=Policy.slideWidth(prev))
        check(Policy.slideHeight(next)>=Policy.slideHeight(prev))
    }
    check(Policy.dockTop(25,2408,450)==25)
    check(Policy.dockTop(0,2408,450)==0)
    check(Policy.dockTop(2300,2408,450)==1958)
    check(Policy.dockTop(25,400,450)==0)
    check(Policy.offset(400,160,8,0) == 8)
    check(Policy.offset(400,160,8,200) == 120)
    check(Policy.offset(400,160,8,400) == 232)
    for (minute in 0..1440) {
        check(Policy.dockActive(minute,1,true,false,1380)==(minute in 1380..1439))
        check(!Policy.dockActive(minute,0,true,false,1380))
        check(!Policy.dockActive(minute,2,false,false,1380))
        check(!Policy.dockActive(minute,5,true,true,1380))
    }
    for (center in listOf(0,540,1080)) {
        check(Policy.offset(1080,1080,20,center)==0)
        for (width in 406..1080) {
            val x=Policy.offset(1080,width,20,center)
            check(x>=0 && x+width<=1080)
        }
    }
    check(Policy.dockActive(600,1,true,false,600))
    check(!Policy.dockActive(599,1,true,false,600))
    val clock=Policy.clockBounds(1080,2408)
    check(clock.width==398 && clock.height==96 && clock.top==17)
    check(clock.side==11 && clock.panelHeight==266)
    check(Policy.clockBounds(2408,1080).width==clock.width)
    check(Policy.offset(1080,clock.width,20,540)==341)
    check(Policy.offset(1080,1080-2*clock.side,clock.side,540)==11)
    val starts=listOf(720L,1050L,1380L).map{it*60000L}
    val intervals=listOf(60,60,10)
    val end=1440L*60000
    val seen=mutableSetOf<Int>()
    for(m in 0 until 1440) {
        val now=m*60000L+59999
        check(Policy.checkSlot(now)==m*60000L)
        val w=Policy.window(now,starts,end,intervals)
        val expected=when {
            m<720 -> -1
            m<1050 -> 0
            m<1380 -> 1
            else -> 2
        }
        check(w.period==expected)
        check(w.next>now && w.next<=end)
        if(expected>=0){
            check(w.slot<=now && w.slot>=starts[expected])
            seen.add((w.slot/60000).toInt())
            check(w.next<= (starts.getOrNull(expected+1)?:end))
        }
    }
    check(seen.toList()==listOf(720,780,840,900,960,1020,1050,1110,1170,1230,1290,1350,1380,1390,1400,1410,1420,1430))
    check(Policy.window(end,starts,end,intervals).period==-1)
    val custom=listOf(0L,37L,61L).map{it*60000}
    check(Policy.window(36*60000L,custom,end,listOf(7,15,20)).next==37*60000L)
    check(Policy.window(60*60000L,custom,end,listOf(7,15,20)).slot==60*60000L)
    check(Policy.window(61*60000L,custom,end,listOf(7,15,20)).next==80*60000L)
    val short=listOf(60,20,10)
    val waiting=Policy.window(1051*60000L,starts,end,short)
    check(waiting.slot==0L && waiting.next==1060*60000L)
    check(Policy.window(1060*60000L,starts,end,short).next==1080*60000L)
    // The epoch minute is offset by 30 minutes from local time in India.
    for(step in 1..59)for(m in 0..59){
        val now=(750L+m)*60000+3210
        val w=Policy.window(now,listOf(1L,750L*60000,900L*60000),end,listOf(60,step,10),m)
        check(w.slot==(750L+(m/step)*step)*60000)
        check(w.next==(750L+minOf(60,(m/step+1)*step))*60000)
    }
    for (step in listOf(1,5,7,20,60,90,1440)) {
        for (m in 0 until 1440) {
            val now=(330L+m)*60000L+23456
            check(Policy.refreshSlot(now,m,step)==(330L+m/step*step)*60000L)
        }
    }
    println("Android policy checks passed")
}
