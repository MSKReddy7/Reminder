package app.theremainder.mobile

fun main() {
    check(Policy.offset(400,160,8,0) == 8)
    check(Policy.offset(400,160,8,200) == 120)
    check(Policy.offset(400,160,8,400) == 232)
    check(!Policy.showProgress(720,720,true,false,false))
    check(Policy.showProgress(720,720,true,false,true))
    check(Policy.showProgress(1020,720,false,true,true))
    val start = 1380L * 60000
    val end = 1440L * 60000
    check(Policy.shouldRing(start,start,end,0,false,1))
    check(!Policy.shouldRing(start,start,end,0,true,1))
    check(!Policy.shouldRing(start,start,end,0,false,0))
    for (n in listOf(5L,10L,15L)) {
        val snooze = Policy.nextRing(start,n,end)
        check(!Policy.shouldRing(snooze-1,start,end,snooze,false,2))
        check(Policy.shouldRing(snooze,start,end,snooze,false,2))
    }
    check(Policy.nextRing(end-1000,15,end)==end)
    check(!Policy.shouldRing(end,start,end,0,false,1))
    val noon=720L*60000
    check(Policy.nextCheck(noon-1,noon,end,1)==noon)
    check(Policy.nextCheck(noon,noon,end,0)==end)
    check(Policy.nextCheck(noon+123456,noon,end,1)==noon+300000)
    check(Policy.nextCheck(end-1,noon,end,1)==end)
    for(i in 0 until 144) {
        val time=noon+i*300000L
        check(Policy.slot(time+10000,noon)==time)
        check(Policy.nextCheck(time,noon,end,8)==time+300000)
    }
    println("Android policy checks passed")
}
